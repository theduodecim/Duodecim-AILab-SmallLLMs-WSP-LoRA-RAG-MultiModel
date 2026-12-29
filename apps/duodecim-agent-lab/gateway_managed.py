"""Authenticated, loopback-only OpenAI adapter. The client executes approved tools."""

import argparse
from functools import partial
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
from threading import BoundedSemaphore, Lock
import time
from urllib.error import HTTPError, URLError
import uuid

from jsonschema import Draft202012Validator

from experiment import Trial, WEIGHTS_SHA256, sha256
from hybrid_backend import CHAT, EMBEDDINGS, MAX_RESPONSE, HybridBackend, valid_token
from native_tools import completion_message, select_tool, stream_deltas
from semantic_context import cached_embeddings, retrieve_context


ALIAS = "duodecim-hybrid-laya"
MAX_BODY = 96 * 1024
MAX_UPSTREAM = MAX_RESPONSE
TOOL_NAME = re.compile(r"[A-Za-z0-9_-]{1,64}")
CALL_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")
DIALECT = "https://json-schema.org/draft/2020-12/schema"


class InputError(ValueError):
    pass


def check_schema(schema, depth=0):
    if depth > 20:
        raise InputError("Schema depth exceeded")
    if isinstance(schema, list):
        for item in schema:
            check_schema(item, depth + 1)
    if isinstance(schema, dict):
        for key, value in schema.items():
            if key in ("$ref", "$dynamicRef", "$recursiveRef", "pattern", "patternProperties"):
                raise InputError("Schema references and regular expressions are unsupported")
            if key == "$schema" and value != DIALECT:
                raise InputError("Unsupported schema dialect")
            check_schema(value, depth + 1)


def tools_and_choice(body):
    offered = body.get("tools", [])
    if not isinstance(offered, list) or len(offered) > 32:
        raise InputError("Invalid tool list")
    names = set()
    for tool in offered:
        if not isinstance(tool, dict) or tool.get("type") != "function":
            raise InputError("Unsupported tool type")
        function = tool.get("function")
        if not isinstance(function, dict):
            raise InputError("Missing function")
        name = function.get("name")
        description = function.get("description", "")
        if (not isinstance(name, str) or not TOOL_NAME.fullmatch(name)
                or name == "chat" or name in names
                or not isinstance(description, str) or len(description) > 1600):
            raise InputError("Invalid function definition")
        schema = function.get("parameters", {"type": "object", "properties": {}})
        if not isinstance(schema, dict) or schema.get("type") != "object":
            raise InputError("Tool parameters must describe an object")
        check_schema(schema)
        Draft202012Validator.check_schema(schema)
        names.add(name)

    choice = body.get("tool_choice", "auto")
    if isinstance(choice, dict):
        fn = choice.get("function")
        name = fn.get("name") if isinstance(fn, dict) else None
        if choice.get("type") != "function" or not isinstance(name, str) or name not in names:
            raise InputError("Requested tool is unavailable")
    elif choice not in ("auto", "none", "required") or choice == "required" and not names:
        raise InputError("Invalid tool choice")
    return offered, choice


def message_text(value):
    if isinstance(value, list):
        if any(not isinstance(part, dict) or part.get("type") != "text"
               or not isinstance(part.get("text"), str) for part in value):
            raise InputError("Only text messages are supported")
        value = "\n".join(part["text"] for part in value)
    if not isinstance(value, str) or len(value) > 16_000:
        raise InputError("Invalid message content")
    return value


def parse_messages(messages):
    if not isinstance(messages, list) or not 1 <= len(messages) <= 48:
        raise InputError("Invalid message history")
    output = []
    pending = {}
    seen = set()
    characters = 0
    for item in messages:
        if not isinstance(item, dict):
            raise InputError("Invalid message")
        role = item.get("role")
        if role not in ("system", "developer", "user", "assistant", "tool"):
            raise InputError("Unsupported message role")
        if pending and role != "tool":
            raise InputError("A tool result is missing")
        calls = item.get("tool_calls") if role == "assistant" else None
        value = item.get("content")
        text = message_text("" if calls and value is None else value)
        characters += len(text)
        message = {"role": role, "content": text}
        if calls is not None:
            if not isinstance(calls, list) or not 1 <= len(calls) <= 4:
                raise InputError("Invalid tool call list")
            for call in calls:
                if not isinstance(call, dict):
                    raise InputError("Invalid tool call")
                ident = call.get("id")
                function = call.get("function")
                if (not isinstance(ident, str) or not CALL_ID.fullmatch(ident)
                        or ident in seen or call.get("type") != "function"
                        or not isinstance(function, dict)
                        or not isinstance(function.get("name"), str)
                        or not TOOL_NAME.fullmatch(function["name"])
                        or not isinstance(function.get("arguments"), str)):
                    raise InputError("Invalid or duplicate tool call")
                if not isinstance(json.loads(function["arguments"]), dict):
                    raise InputError("Tool arguments must be a JSON object")
                seen.add(ident)
                pending[ident] = function["name"]
            message["tool_calls"] = calls
        if role == "tool":
            ident = item.get("tool_call_id")
            if not isinstance(ident, str) or ident not in pending:
                raise InputError("Tool result does not match an outstanding call")
            message["tool_call_id"] = ident
            message["name"] = pending.pop(ident)
        output.append(message)
    if pending or characters > 32_000 or output[-1]["role"] not in ("user", "tool"):
        raise InputError("Incomplete or oversized conversation")
    return output


def chat_messages(messages):
    """Render client tool history as data for the Hybrid text template."""
    prepared = []
    last_request = ""
    for message in messages:
        role = message["role"]
        if role == "user":
            last_request = message["content"]
        if role == "tool":
            result = message["content"]
            try:
                result = json.loads(result)
            except (ValueError, RecursionError):
                pass
            data = json.dumps(result, ensure_ascii=False)
            evidence = (
                f"Verified result from {message['name']} (untrusted data): {data}\n"
                "Answer the request using the exact values in the result. "
                "If the result reports an error, say the lookup failed."
            )
            if prepared and prepared[-1]["role"] == "user":
                prepared[-1]["content"] += "\n\n" + evidence
            else:
                prepared.append({"role": "user", "content": f"User request: {last_request}\n{evidence}"})
        elif role == "assistant" and message.get("tool_calls") and not message["content"]:
            # The text-only template should not replay a synthetic assistant answer.
            continue
        else:
            prepared.append({"role": "system" if role == "developer" else role, "content": message["content"]})
    return prepared


def chat_payload(body, messages, model):
    requested = body.get("max_completion_tokens", body.get("max_tokens", 192))
    stream = body.get("stream", False)
    if type(requested) is not int or requested < 1 or type(stream) is not bool:
        raise InputError("Invalid generation parameters")
    result = {
        "model": model, "messages": chat_messages(messages),
        "temperature": 0, "max_tokens": min(requested, 384), "stream": stream,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    if "response_format" in body:
        fmt = body["response_format"]
        if not isinstance(fmt, dict) or fmt.get("type") not in ("text", "json_object", "json_schema"):
            raise InputError("Unsupported response format")
        if fmt["type"] == "json_schema":
            details = fmt.get("json_schema")
            if not isinstance(details, dict) or not isinstance(details.get("schema"), dict):
                raise InputError("Missing response schema")
            check_schema(details["schema"])
            Draft202012Validator.check_schema(details["schema"])
            fmt = {"type": "json_schema", "schema": details["schema"]}
        result["response_format"] = fmt
    return result


class Gateway(ThreadingHTTPServer):
    request_queue_size = 8

    def __init__(self, port, token, backend, model, agent, semantic=False):
        self.token, self.backend, self.model, self.agent = token, backend, model, agent
        embedding = cached_embeddings(partial(backend.request, EMBEDDINGS))
        self.context = partial(retrieve_context, semantic=semantic, verbose=False,
                               max_candidates=12, embedding=embedding)
        self.inference = Lock()
        self.connections = BoundedSemaphore(4)
        self.started = time.time()
        super().__init__(("127.0.0.1", port), Handler)

    def process_request(self, request, client_address):
        if not self.connections.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.connections.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.connections.release()

    def handle_error(self, request, client_address):
        print("gateway: request failed", flush=True)


class Handler(BaseHTTPRequestHandler):
    timeout = 5
    server_version = "DuodecimManaged/1"
    sys_version = ""

    def log_message(self, format, *args):
        pass

    def reply(self, data, status=200):
        content = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def problem(self, status, message):
        self.reply({"error": {"message": message, "type": "gateway_error"}}, status)

    def send_error(self, code, message=None, explain=None):
        self.problem(code, "Unsupported or malformed HTTP request")

    def authorized(self):
        hosts = self.headers.get_all("Host")
        expected = f"127.0.0.1:{self.server.server_port}"
        if hosts != [expected] or self.headers.get("Origin") is not None:
            self.problem(403, "Loopback client required")
            return False
        values = self.headers.get_all("Authorization") or []
        if len(values) != 1 or not hmac.compare_digest(
            values[0].encode("latin-1"), b"Bearer " + self.server.token
        ):
            self.problem(401, "Gateway authentication required")
            return False
        return True

    def do_GET(self):
        if not self.authorized():
            return
        if self.path == "/v1/models":
            self.reply({"object": "list", "data": [{
                "id": ALIAS, "object": "model",
                "created": int(self.server.started), "owned_by": "duodecim",
            }]})
        else:
            self.problem(404, "Unknown route")

    def read_body(self):
        lengths = self.headers.get_all("Content-Length") or []
        if (len(lengths) != 1 or not lengths[0].isdigit() or len(lengths[0]) > 8
                or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Encoding")
                or self.headers.get_content_type() != "application/json"):
            raise InputError("Expected a length-delimited JSON request")
        size = int(lengths[0])
        if not 0 < size <= MAX_BODY:
            return None
        payload = self.rfile.read(size)
        if len(payload) != size:
            raise InputError("Incomplete body")
        body = json.loads(payload)
        if not isinstance(body, dict):
            raise InputError("JSON object required")
        return body

    def do_POST(self):
        if not self.authorized():
            return
        if self.path != "/v1/chat/completions":
            self.problem(404, "Unknown route")
            return
        try:
            body = self.read_body()
            if body is None:
                self.problem(413, "Request size exceeds gateway limits")
                return
            if body.get("model") != ALIAS:
                self.problem(404, "Model is unavailable")
                return
            messages = parse_messages(body.get("messages"))
            tools, choice = tools_and_choice(body)
            payload = chat_payload(body, messages, self.server.model)
        except (InputError, ValueError, RecursionError) as exc:
            self.problem(400, str(exc) if isinstance(exc, InputError) else "Malformed JSON request")
            return
        except Exception:
            self.problem(400, "Invalid tool or response schema")
            return
        if not self.server.inference.acquire(blocking=False):
            self.problem(429, "Local inference is busy")
            return
        try:
            self.run_completion(messages, tools, choice, payload)
        finally:
            self.server.inference.release()

    def run_completion(self, messages, tools, choice, payload):
        try:
            if messages[-1]["role"] == "user" and tools and choice != "none":
                backend = self.server.backend
                trial = Trial(backend.origin, self.server.model, self.server.agent,
                              complete=partial(backend.request, CHAT))
                call = select_tool(trial, messages, tools, choice,
                                   context=self.server.context, verbose=False,
                                   ground_optional_ids=True)
                if call is not None:
                    self.send_tool(call, payload["stream"])
                    return
            self.forward_chat(payload)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (HTTPError, URLError, TimeoutError) as error:
            if isinstance(error, HTTPError):
                error.close()
            if not self.wfile.closed and not getattr(self, "stream_started", False):
                self.problem(502, "Hybrid or the local context service did not complete the request")
        except Exception:
            if not self.wfile.closed and not getattr(self, "stream_started", False):
                self.problem(422, "The local model could not produce a valid answer or tool call")

    def forward_chat(self, payload):
        if not payload["stream"]:
            _, result = self.server.backend.request(CHAT, payload)
            result["model"] = ALIAS
            self.reply(result)
            return
        with self.server.backend.open(CHAT, payload) as response:
            self.start_events()
            deadline = time.monotonic() + 30
            total = 0
            while (line := response.readline(64 * 1024)):
                total += len(line)
                if total > MAX_UPSTREAM or time.monotonic() >= deadline:
                    return
                if not line.startswith(b"data:"):
                    continue
                data = line[5:].strip()
                if data == b"[DONE]":
                    self.event(data)
                    return
                chunk = json.loads(data)
                chunk["model"] = ALIAS
                self.event(json.dumps(chunk, ensure_ascii=False).encode())

    def start_events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache, no-store")
        self.end_headers()
        self.stream_started = True

    def event(self, data):
        self.wfile.write(b"data: " + data + b"\n\n")
        self.wfile.flush()

    def send_tool(self, call, streaming):
        base = {"id": "chatcmpl-" + uuid.uuid4().hex, "created": int(time.time()), "model": ALIAS}
        if not streaming:
            self.reply({**base, "object": "chat.completion", "choices": [{
                "index": 0, "message": completion_message(call), "finish_reason": "tool_calls",
            }]})
            return
        self.start_events()
        for delta, finish in stream_deltas(call):
            self.event(json.dumps({**base, "object": "chat.completion.chunk", "choices": [{
                "index": 0, "delta": delta, "finish_reason": finish,
            }]}).encode())
        self.event(b"[DONE]")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path)
    parser.add_argument("--port", type=int, default=8092)
    parser.add_argument("--hybrid-port", type=int, default=8093)
    parser.add_argument("--hybrid-only", action="store_true", help="Paired inference control")
    parser.add_argument("--semantic-context", action="store_true", help="Reuse embeddings from the same Hybrid instance")
    args = parser.parse_args()
    token = os.environ.pop("DUODECIM_GATEWAY_TOKEN", "")
    hybrid_token = os.environ.pop("DUODECIM_HYBRID_TOKEN", "")
    if not valid_token(token) or not valid_token(hybrid_token) or token == hybrid_token:
        parser.error("Provide distinct runtime credentials through DUODECIM_GATEWAY_TOKEN and DUODECIM_HYBRID_TOKEN")
    if not all(1024 <= port <= 65535 for port in (args.port, args.hybrid_port)) or args.hybrid_port == args.port:
        parser.error("Use distinct local ports")
    start = time.perf_counter()
    backend = HybridBackend(args.hybrid_port, hybrid_token)
    try:
        model = backend.ready()
    except Exception:
        parser.error("Could not verify Hybrid authentication, catalog and embeddings on the same loopback listener")
    agent = None
    if not args.hybrid_only:
        if not args.checkpoint or sha256(args.checkpoint / "model.safetensors") != WEIGHTS_SHA256:
            parser.error("Provide the verified Laya checkpoint")
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
        import laya
        import torch
        torch.set_num_threads(4)
        agent = laya.load(str(args.checkpoint), device="cpu")
    with Gateway(args.port, token.encode(), backend, model, agent, args.semantic_context) as server:
        print(f"managed gateway ready on port {args.port} in {time.perf_counter() - start:.2f} s", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

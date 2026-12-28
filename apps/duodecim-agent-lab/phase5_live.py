"""Small Phase 5 battery. Uses real inference and client-owned synthetic read tools."""

import argparse
import json
import os
import time
from urllib.error import HTTPError
from urllib.request import Request

from experiment import HTTP
from gateway_managed import ALIAS


def call(port, token, messages, **params):
    body = {"model": ALIAS, "messages": messages, "max_tokens": 64, **params}
    req = Request(f"http://127.0.0.1:{port}/v1/chat/completions", json.dumps(body).encode(),
                  {"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    start = time.perf_counter()
    with HTTP.open(req, timeout=35) as response:
        if not body.get("stream"):
            content = json.load(response)
            return content["choices"][0], round((time.perf_counter() - start) * 1000)
        chunks = []
        first = None
        for line in response:
            if not line.startswith(b"data:"):
                continue
            data = line[5:].strip()
            if data == b"[DONE]":
                break
            for choice in json.loads(data).get("choices", []):
                content = choice.get("delta", {}).get("content")
                if content:
                    since_start = round((time.perf_counter() - start) * 1000)
                    first = since_start if first is None else first
                    chunks.append((content, since_start))
        else:
            raise ValueError("Stream did not finish")
        return {"text": "".join(text for text, _ in chunks), "chunks": len(chunks),
                "ttft_ms": first, "last_ms": chunks[-1][1] if chunks else None}, round((time.perf_counter() - start) * 1000)


def report(case, **fields):
    print(json.dumps({"case": case, **fields}, ensure_ascii=False), flush=True)


def run(port, token, required=False):
    catalog = Request(f"http://127.0.0.1:{port}/v1/models", headers={"Authorization": "Bearer " + token})
    with HTTP.open(catalog, timeout=5) as response:
        report("catalog", status=response.status, model=json.load(response)["data"][0]["id"])
    sys = {"role": "system", "content": "Respond truthfully and concisely. Do not explain the format."}
    user = lambda content: {"role": "user", "content": content}
    assistant = lambda content: {"role": "assistant", "content": content}

    choice, ms = call(port, token, [sys, user("Saludá en español en dos palabras.")])
    report("saludo", text=choice["message"]["content"], ms=ms)
    choice, ms = call(port, token, [
        sys, user("La ciudad ficticia se llama Lumbre. Respondé recibido."), assistant("Recibido."),
        user("¿Cuál era el nombre exacto de la ciudad? Respondé solo el nombre."),
    ])
    text = choice["message"]["content"]
    report("multiturno", matched="lumbre" in text.casefold(), text=text, ms=ms)

    fmt = {"type": "json_schema", "json_schema": {"name": "amount", "schema": {
        "type": "object", "properties": {"quantity": {"type": "integer"}},
        "required": ["quantity"], "additionalProperties": False,
    }}}
    choice, ms = call(port, token, [sys, user('Extraé la cantidad de "Hay 7 cajas selladas".')], response_format=fmt)
    try:
        payload = json.loads(choice["message"]["content"])
    except (TypeError, ValueError):
        payload = None
    report("json", matched=payload == {"quantity": 7}, data=payload, ms=ms)

    response, ms = call(port, token, [sys, user("Escribí dos frases sobre un tren nocturno.")], stream=True)
    report("stream", **response, ms=ms)

    read_stock = {"type": "function", "function": {"name": "read_stock", "description": "Read the current inventory quantity for an SKU",
        "parameters": {"type": "object", "properties": {"sku": {"type": "string", "enum": ["M12", "Z45"]}},
                       "required": ["sku"], "additionalProperties": False}}}
    read_colour = {"type": "function", "function": {"name": "read_colour", "description": "Read the color for an SKU",
        "parameters": read_stock["function"]["parameters"]}}
    tools = [read_colour, read_stock]
    first = [sys, user("Consultá la cantidad en inventario del artículo M12. Devolvé solo la cantidad.")]
    choice, first_ms = call(port, token, first, tools=tools,
                            tool_choice="required" if required else "auto")
    tool_calls = choice["message"].get("tool_calls", [])
    stock = {"M12": 74, "Z45": 11}
    result = {
        "selected": tool_calls[0]["function"]["name"] if tool_calls else None,
        "valid_arguments": False, "client_executed": False, "used_result": False,
        "ms": first_ms,
    }
    if len(tool_calls) == 1 and result["selected"] == "read_stock":
        proposed = tool_calls[0]
        args = json.loads(proposed["function"]["arguments"])
        result["valid_arguments"] = args == {"sku": "M12"}
        if result["valid_arguments"]:
            quantity = stock[args["sku"]]
            result["client_executed"] = True
            result_msg = {"role": "tool", "tool_call_id": proposed["id"],
                          "content": json.dumps({"quantity": quantity})}
            final, second_ms = call(port, token, first + [choice["message"], result_msg], tools=tools)
            result["used_result"] = str(quantity) in final["message"]["content"]
            result["ms"] += second_ms
            try:
                call(port, token, first + [choice["message"], {**result_msg, "tool_call_id": "unknown"}], tools=tools)
            except HTTPError as error:
                result["unknown_result_http"] = error.code
                error.close()
    report("tool_required" if required else "tool_auto", **result)


def disconnect(port, token):
    # Close after a content event. Recovery of the gateway slot is observable;
    # the client cannot see exactly when the upstream engine ceased computing.
    messages = [{"role": "user", "content": "Enumera doce objetos diferentes de una estación de tren."}]
    base = f"http://127.0.0.1:{port}/v1/chat/completions"
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
    req = Request(base, json.dumps({"model": ALIAS, "messages": messages,
                                  "stream": True, "max_tokens": 192}).encode(), headers)
    chunks_seen = 0
    with HTTP.open(req, timeout=20) as response:
        for line in response:
            if not line.startswith(b"data:"):
                continue
            value = line[5:].strip()
            if value == b"[DONE]":
                break
            if any(choice.get("delta", {}).get("content") for choice in json.loads(value)["choices"]):
                chunks_seen += 1
                break
    start = time.perf_counter()
    for _ in range(10):
        try:
            _, _ = call(port, token, [{"role": "user", "content": "Contestá OK."}])
            report("disconnect", chunks_seen=chunks_seen, next_request_status=200,
                   recovery_ms=round((time.perf_counter() - start) * 1000))
            return
        except HTTPError as error:
            status = error.code
            error.close()
            if status != 429:
                report("disconnect", chunks_seen=chunks_seen, next_request_status=status)
                return
            time.sleep(0.1)
    report("disconnect", chunks_seen=chunks_seen, next_request_status=429)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8092)
    parser.add_argument("--required-tool", action="store_true")
    parser.add_argument("--disconnect", action="store_true")
    args = parser.parse_args()
    token = os.environ.pop("DUODECIM_GATEWAY_TOKEN")
    if args.disconnect:
        disconnect(args.port, token)
    else:
        run(args.port, token, args.required_tool)

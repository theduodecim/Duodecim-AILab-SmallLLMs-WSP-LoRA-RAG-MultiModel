"""Local browser client for the Nano Agent. Standard library only."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import re
import secrets
import time
import urllib.request

from agent import ROOT, OPENER, call_model, strict_load
from safe_tools import Workspace, WRITE_TOOLS, calculate, execute, validate

HERE = Path(__file__).resolve().parent
MAX_BODY = 16384
TTL = 300

def chat_model(port, prompt):
    payload = {"messages": [{"role": "user", "content": prompt}],
               "temperature": 0, "seed": 42, "max_tokens": 768,
               "stream": False, "cache_prompt": True}
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"})
    start = time.perf_counter()
    with OPENER.open(req, timeout=120) as response:
        data = json.loads(response.read(2 * 1024 * 1024))
    choice = data["choices"][0]
    content = choice["message"]["content"]
    if not isinstance(content, str):
        raise ValueError("Respuesta de chat inválida")
    timing = data.get("timings") or {}
    return content, {"tps": timing.get("predicted_per_second"),
                     "tokens": timing.get("predicted_n", data.get("usage", {}).get("completion_tokens")),
                     "wall_ms": (time.perf_counter() - start) * 1000,
                     "generation_ms": timing.get("predicted_ms"),
                     "finish_reason": choice.get("finish_reason")}

class Runtime:
    def __init__(self, workspace, model_port, agent_call=call_model, chat_call=chat_model):
        self.workspace = workspace
        self.port = model_port
        self.agent_call = agent_call
        self.chat_call = chat_call
        self.pending = None

    def expire(self):
        if self.pending and time.monotonic() >= self.pending["expires"]:
            self.pending = None

    def message(self, payload):
        self.expire()
        if self.pending:
            raise ValueError("Confirma o cancela la escritura pendiente primero.")
        if type(payload) is not dict or set(payload) != {"mode", "prompt"}:
            raise ValueError("Solicitud inválida")
        mode, prompt = payload["mode"], payload["prompt"]
        if mode not in ("chat", "agent") or not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 2000:
            raise ValueError("Modo o mensaje inválido")
        prompt = prompt.strip()
        if mode == "chat":
            content, metrics = self.chat_call(self.port, prompt)
            return {"status": "chat", "result": content, "metrics": metrics}
        start = time.perf_counter()
        if prompt.startswith("/calc ") or re.fullmatch(r"[0-9.()+*/% \t-]+", prompt):
            expr = prompt[6:] if prompt.startswith("/calc ") else prompt
            return {"status": "executed", "tool": "calculate", "result": str(calculate(expr)),
                    "metrics": {"tps": None, "tokens": 0, "wall_ms": (time.perf_counter() - start) * 1000}}
        action, metrics = self.agent_call(self.port, prompt)
        tool = validate(action)
        if tool in WRITE_TOOLS:
            try:
                if tool == "create_pdf":
                    self.workspace.pdf_path(action["path"])
                else:
                    self.workspace.path(action["path"], file_only=tool == "create_file")
            except (ValueError, OSError) as exc:
                raise ValueError(f"{exc}. Herramienta: {tool}; ruta propuesta: {ascii(action['path'][:180])}") from exc
            self.pending = {"id": secrets.token_urlsafe(24), "action": action,
                            "expires": time.monotonic() + TTL}
            return {"status": "pending", "id": self.pending["id"], "action": action,
                    "metrics": metrics, "expires_seconds": TTL}
        result = execute(self.workspace, action)
        return {"status": "chat" if tool == "reply" else "executed",
                "tool": tool, "result": result, "metrics": metrics}

    def confirm(self, payload):
        self.expire()
        if (type(payload) is not dict or set(payload) != {"id", "approve"}
                or type(payload["id"]) is not str or type(payload["approve"]) is not bool):
            raise ValueError("Confirmación inválida")
        if not self.pending or not secrets.compare_digest(payload["id"], self.pending["id"]):
            raise ValueError("Solicitud inexistente o vencida")
        action = self.pending["action"]
        self.pending = None  # Single-use, even if the write fails.
        if not payload["approve"]:
            return {"status": "cancelled", "result": "Cancelado. No se creó nada."}
        result = execute(self.workspace, action, approve=lambda _: True)
        return {"status": "executed", "tool": action["tool"], "result": result}

def make_handler(runtime, port, csrf):
    authority = f"127.0.0.1:{port}"
    origin = "http://" + authority
    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(10)

        def send_data(self, status, content, mime):
            self.send_response(status)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(content)

        def send_json(self, status, value):
            self.send_data(status, json.dumps(value, ensure_ascii=False).encode("utf-8"),
                           "application/json; charset=utf-8")

        def allowed_host(self):
            return self.headers.get("Host") == authority

        def do_GET(self):
            if not self.allowed_host():
                return self.send_json(403, {"error": "Host no autorizado"})
            if self.path == "/":
                page = (HERE / "web.html").read_text(encoding="utf-8").replace("__CSRF__", csrf)
                return self.send_data(200, page.encode("utf-8"), "text/html; charset=utf-8")
            assets = {"/app.js": ("web.js", "text/javascript; charset=utf-8"),
                      "/app.css": ("web.css", "text/css; charset=utf-8")}
            if self.path in assets:
                name, mime = assets[self.path]
                return self.send_data(200, (HERE / name).read_bytes(), mime)
            self.send_json(404, {"error": "No encontrado"})

        def do_POST(self):
            if (not self.allowed_host() or self.headers.get("Origin") != origin
                    or not secrets.compare_digest(self.headers.get("X-Nano-CSRF", ""), csrf)):
                return self.send_json(403, {"error": "Origen no autorizado"})
            if self.path not in ("/api/message", "/api/confirm"):
                return self.send_json(404, {"error": "No encontrado"})
            if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
                return self.send_json(415, {"error": "Se requiere JSON"})
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= MAX_BODY:
                    return self.send_json(413, {"error": "Tamaño inválido"})
                payload = strict_load(self.rfile.read(length).decode("utf-8"))
                result = runtime.message(payload) if self.path == "/api/message" else runtime.confirm(payload)
                self.send_json(200, result)
            except (ValueError, TypeError, KeyError, ArithmeticError, SyntaxError, OSError) as exc:
                self.send_json(400, {"error": str(exc)[:500]})
            except Exception:
                self.send_json(502, {"error": "Error del servidor local; no se aprobó ninguna acción nueva."})
    return Handler

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8098, help="Puerto de la interfaz web")
    parser.add_argument("--model-port", type=int, default=8097, help="Puerto de llama-server existente")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535 or not 1 <= args.model_port <= 65535 or args.port == args.model_port:
        parser.error("Puertos inválidos o iguales")
    runtime = Runtime(Workspace(ROOT / "agent_workspace"), args.model_port)
    handler = make_handler(runtime, args.port, secrets.token_urlsafe(32))
    with HTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Nano Agent: http://127.0.0.1:{args.port}", flush=True)
        print(f"llama-server: http://127.0.0.1:{args.model_port}", flush=True)
        print(f"Workspace: {runtime.workspace.root}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()

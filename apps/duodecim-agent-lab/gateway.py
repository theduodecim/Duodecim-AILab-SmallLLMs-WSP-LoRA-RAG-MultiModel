
import json
import os
import time
import uuid
from native_tools import (
    select_tool,
    completion_message,
    stream_deltas
)
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer

from experiment import (
    Trial, CHECKPOINT, MODEL,
    request, schema, sha256, WEIGHTS_SHA256
)

os.environ["HF_HUB_OFFLINE"] = "1"

import laya
import torch

API = "http://127.0.0.1:8091"
PORT = 8092
ALIAS = "duodecim-hybrid-laya"
DOWNLOADS = (Path.home() / "Downloads").resolve()

torch.set_num_threads(4)

print("Cargando Hybrid...", flush=True)
_, models = request(f"{API}/v1/models")
model = next(
    item["id"] for item in models["data"]
    if Path(item["id"]).name == MODEL
)

print("Verificando Laya...", flush=True)
if sha256(CHECKPOINT / "model.safetensors") != WEIGHTS_SHA256:
    raise RuntimeError("Checkpoint Laya incorrecto")

agent = laya.load(str(CHECKPOINT), device="cpu")

OPTIONS = {
    "chat": "Conversar, responder preguntas o explicar informacion.",
    "write_file": "Crear un archivo de texto solicitado explicitamente."
}


def solve(messages):
    prompt = next(
        (m["content"] for m in reversed(messages)
         if m["role"] == "user"), ""
    )

    if not isinstance(prompt, str):
        return "Por ahora solo admito mensajes de texto."

    trial = Trial(API, model, agent)

    decision = trial.decide(
        "gateway_route",
        "Selecciona la accion solicitada por el usuario.",
        prompt,
        OPTIONS
    )

    print(f"[LAYA] Decision: {decision}", flush=True)

    if decision == "chat":
        history = [
            m for m in messages
            if m["role"] in ("user", "assistant")
            and isinstance(m.get("content"), str)
        ][-6:]

        _, result = request(
            f"{API}/v1/chat/completions",
            {
                "model": model,
                "messages": history,
                "temperature": 0,
                "max_tokens": 256,
                "chat_template_kwargs": {
                    "enable_thinking": False
                }
            }
        )
        return result["choices"][0]["message"]["content"]

    # Only explicit, user-requested file creation.
    if not any(word in prompt.lower() for word in (
        "crea", "creá", "escribe", "escribí",
        "create", "write", "guardar", "guardá"
    )):
        return "No se autorizo explicitamente crear un archivo."

    output_schema = {
        "type": "object",
        "properties": {
            "filename": {"type": "string"},
            "content": {"type": "string"}
        },
        "required": ["filename", "content"],
        "additionalProperties": False
    }

    raw = trial.hybrid(
        "file_arguments",
        "Extrae el nombre del archivo sin directorios "
        "y su contenido exacto. Devuelve JSON.",
        prompt,
        output_schema
    )

    args = json.loads(raw)
    filename = args["filename"]
    content = args["content"]

    print(f"[HYBRID] Archivo: {filename}", flush=True)

    if (
        not isinstance(filename, str)
        or not isinstance(content, str)
        or not filename.lower().endswith(".txt")
        or "/" in filename
        or "\\" in filename
        or ":" in filename
        or filename not in prompt
        or len(content) > 4096
        or content not in prompt
        or not content
    ):
        return "Argumentos invalidos. No se creo el archivo."

    target = (DOWNLOADS / filename).resolve()

    if target.parent != DOWNLOADS:
        return "Ruta no autorizada."

    try:
        with target.open("x", encoding="utf-8") as file:
            file.write(content)
    except FileExistsError:
        return "El archivo ya existe. No se sobrescribio."

    verified = target.read_text(encoding="utf-8") == content

    print(f"[TOOL] {target} verified={verified}", flush=True)

    if verified:
        return f"Archivo creado y verificado: {target}"

    return "No se pudo verificar el contenido del archivo."


class Handler(BaseHTTPRequestHandler):

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/v1/models":
            self.send_json({
                "object": "list",
                "data": [{
                    "id": ALIAS,
                    "object": "model",
                    "created": int(time.time()),
                    "owned_by": "duodecim"
                }]
            })
        else:
            self.send_json({"error": "Not found"}, 404)

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            self.send_json({"error": "Not found"}, 404)
            return

        try:
            length = int(self.headers["Content-Length"])
            if length > 1000000:
                self.send_json({"error": "Request too large"}, 413)
                return

            body = json.loads(self.rfile.read(length))

            tools = body.get("tools") or []

            print(f"[TOOLS] Recibidas: {len(tools)}", flush=True)

            for tool in tools:
                print(
                    json.dumps(tool, ensure_ascii=False, indent=2),
                    flush=True
                )

            print(f"[TOOL_CHOICE] {body.get('tool_choice')}", flush=True)

            messages = body["messages"]
            trial = Trial(API, model, agent)

            tool_call = select_tool(
                trial,
                messages,
                tools,
                body.get("tool_choice")
            )

            if tool_call:
                answer = None
            elif messages[-1].get("role") == "tool":
                result = messages[-1].get("content", "")
                print(f"[NATIVE][RESULT] {result}", flush=True)
                answer = f"Resultado de la herramienta:\n{result}"
            else:
                answer = solve(messages)

        except Exception as exc:
            print(f"[ERROR] {exc}", flush=True)
            self.send_json({
                "error": {
                    "message": str(exc),
                    "type": "gateway_error"
                }
            }, 500)
            return

        completion_id = "chatcmpl-" + uuid.uuid4().hex
        base = {
            "id": completion_id,
            "created": int(time.time()),
            "model": ALIAS
        }

        if body.get("stream"):
            self.send_response(200)
            self.send_header(
                "Content-Type", "text/event-stream"
            )
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()

            deltas = (
                stream_deltas(tool_call)
                if tool_call else [
                    ({"role": "assistant"}, None),
                    ({"content": answer}, None),
                    ({}, "stop")
                ]
            )

            for delta, finish in deltas:
                chunk = {
                    **base,
                    "object": "chat.completion.chunk",
                    "choices": [{
                        "index": 0,
                        "delta": delta,
                        "finish_reason": finish
                    }]
                }

                self.wfile.write(
                    ("data: " + json.dumps(
                        chunk, ensure_ascii=False
                    ) + "\n\n").encode("utf-8")
                )
                self.wfile.flush()

            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()

        else:
            message = (
                completion_message(tool_call)
                if tool_call else {
                    "role": "assistant",
                    "content": answer
                }
            )

            self.send_json({
                **base,
                "object": "chat.completion",
                "choices": [{
                    "index": 0,
                    "message": message,
                    "finish_reason": (
                        "tool_calls" if tool_call else "stop"
                    )
                }]
            })


print(f"Gateway activo: http://127.0.0.1:{PORT}/v1")
print(f"Modelo: {ALIAS}")
print(f"Directorio autorizado: {DOWNLOADS}")

HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

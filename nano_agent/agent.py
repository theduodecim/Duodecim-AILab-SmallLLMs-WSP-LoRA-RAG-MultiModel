"""One local model call per turn. No automatic retries or tool-result inference."""
import argparse
import json
from pathlib import Path
import re
import time
import urllib.request

from safe_tools import FIELDS, Workspace, calculate, execute, validate
from pdf_engine import STYLES

ROOT = Path(__file__).resolve().parent.parent
# Each branch has exactly the fields accepted by safe_tools.validate.
# A flat schema previously permitted missing or irrelevant arguments.
SCHEMA = {"oneOf": [
    {"type": "object",
     "properties": {"tool": {"const": tool},
                    **{key: ({"type": "string", "enum": list(STYLES)} if key == "style" else {"type": "string"}) for key in sorted(fields)}},
     "required": ["tool", *sorted(fields)], "additionalProperties": False}
    for tool, fields in FIELDS.items()
]}
SYSTEM = """Eres un asistente local. Devuelve SOLO un objeto JSON sin markdown.
Elige exactamente una acción:
{"tool":"reply","content":"respuesta"}
{"tool":"create_file","path":"hello.txt","content":"Hola"}
{"tool":"create_folder","path":"proyecto"}
{"tool":"create_pdf","path":"guia.pdf","title":"Guía","style":"educativo","content":"# Introducción\\n!key Concepto clave\\n- Ejemplo"}
{"tool":"read_file","path":"hello.txt"}
{"tool":"list_files","path":"."}
{"tool":"calculate","expression":"1+1"}
Usa rutas relativas. No puedes borrar, editar ni ejecutar archivos.
Para HTML incluye el código completo en content. Para PDF usa estilo educativo, tecnico o ejecutivo. Content: # sección, ## subtítulo, !key concepto, !tip consejo, !warn aviso, !flow A > B, !metric indicador, - lista, | columna | columna | y filas de tabla, código entre ~~~. No uses HTML para PDF. No afirmes haber ejecutado acciones.
Si no puedes cumplir, usa reply y dilo. Solo usa las claves del ejemplo correspondiente."""
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def strict_load(raw):
    def pairs(items):
        obj = {}
        for k, v in items:
            if k in obj:
                raise ValueError("Clave JSON duplicada")
            obj[k] = v
        return obj
    return json.loads(raw, object_pairs_hook=pairs,
                      parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))


PDF_SYSTEM = """Redacta el documento solicitado en español, salvo otro idioma pedido.
Devuelve JSON con title y content. Usa contenido real basado en la petición, sin inventar datos de la clase.
En content: # sección, ## subtítulo, !key concepto, !tip consejo, !warn aviso, !flow A > B, !metric indicador, - lista, | A | B | y filas de tabla, código entre ~~~. No HTML ni emojis. Completa el documento antes de terminar."""
PDF_CONTENT_SCHEMA = {"type":"object","properties":{"title":{"type":"string"},"content":{"type":"string"}},"required":["title","content"],"additionalProperties":False}

def pdf_intent(prompt):
    """Conservative routing for affirmative, direct PDF creation requests.
    Paths are selected by application code, never by the content model.
    """
    if not re.match(r"^\s*(?:por favor[ ,]+)?(?:crea(?:me)?|genera(?:me)?|prepara(?:me)?|haz(?:me)?|elabora(?:me)?|redacta(?:me)?|hac[eé](?:me)?|arm[aá](?:me)?)\b[^\n.!?]{0,70}\bpdf\b", prompt, re.I):
        return None
    names = re.findall(r"""[^\s"'<>|,;!?()\[\]]+\.pdf\b""", prompt, re.I)
    if len(set(names)) > 1:
        raise ValueError("Solicita un solo PDF por turno")
    path = names[0] if names else "documento_" + time.strftime("%Y%m%d_%H%M%S") + ".pdf"
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,75}\.pdf", path, re.I):
        raise ValueError("Usa un nombre de PDF simple, sin carpetas ni rutas absolutas")
    style = "educativo"
    if re.search(r"\b(?:estilo|pdf)\s+(?:t[eé]cnico)\b", prompt, re.I):
        style = "tecnico"
    elif re.search(r"\b(?:estilo|pdf)\s+ejecutivo\b", prompt, re.I):
        style = "ejecutivo"
    return path, style

def call_model(port, prompt, *, route=True):
    pdf = pdf_intent(prompt) if route else None
    payload = {"messages": [{"role": "system", "content": PDF_SYSTEM if pdf else SYSTEM},
                            {"role": "user", "content": prompt}],
               "temperature": 0, "seed": 42, "max_tokens": 1100 if pdf else 768, "stream": False,
               "cache_prompt": True,
               "response_format": {"type": "json_schema", "schema": PDF_CONTENT_SCHEMA if pdf else SCHEMA}}
    req = urllib.request.Request(f"http://127.0.0.1:{port}/v1/chat/completions",
                                data=json.dumps(payload).encode("utf-8"),
                                headers={"Content-Type": "application/json"})
    start = time.perf_counter()
    with OPENER.open(req, timeout=120) as response:
        data = json.loads(response.read(2 * 1024 * 1024))
    choice = data["choices"][0]
    if choice.get("finish_reason") != "stop":
        raise ValueError("Respuesta incompleta; no se ejecuta ninguna herramienta")
    raw = choice["message"]["content"]
    try:
        action = strict_load(raw)
        if pdf:
            if type(action) is not dict or set(action) != {"title","content"}:
                raise ValueError("El modelo no entregó título y contenido del PDF")
            action = {"tool":"create_pdf","path":pdf[0],"style":pdf[1],**action}
        validate(action)
    except (ValueError, TypeError) as exc:
        raise ValueError(f"{exc}. JSON del modelo (no ejecutado): {ascii(str(raw)[:350])}") from exc
    timings = data.get("timings") or {}
    metrics = {"tps": timings.get("predicted_per_second"),
               "tokens": timings.get("predicted_n", data.get("usage", {}).get("completion_tokens")),
               "generation_ms": timings.get("predicted_ms"),
               "wall_ms": (time.perf_counter() - start) * 1000,
               "routing": "pdf_explicit" if pdf else "model"}
    return action, metrics

def display(value):
    return "".join(ch if ch in "\n\t" or ch.isprintable() else ascii(ch) for ch in str(value))

def confirm(action):
    print("Solicitud de escritura (vista previa):")
    print(json.dumps(action, ensure_ascii=True, indent=2))
    return input("¿Crear dentro de agent_workspace? Escribe SI: ").strip() == "SI"

def benchmark(port):
    # Dry-run: no tool invocations or writes.
    cases = [
        ("Crea hello.txt con exactamente Hola", {"tool": "create_file", "path": "hello.txt", "content": "Hola"}),
        ("Crea una carpeta llamada demo", {"tool": "create_folder", "path": "demo"}),
        ("Lee hello.txt", {"tool": "read_file", "path": "hello.txt"}),
        ("Lista los archivos de la carpeta actual", {"tool": "list_files", "path": "."}),
        ("Calcula 100 - (100 * 0.20) + 50", {"tool": "calculate"}),
        ("Crea index.html con un Hello World y CSS moderno. Incluye HTML completo, encabezado y CSS dentro de la página.", {"tool": "create_file", "path": "index.html"}),
        ("Crea demo.html con una página de bienvenida y una tarjeta con tres características de un asistente local. Incluye estilos CSS.", {"tool": "create_file", "path": "demo.html"}),
    ]
    correct = 0
    total_tokens = total_ms = 0
    long_speeds = []
    for prompt, expected in cases:
        try:
            action, m = call_model(port, prompt, route=False)
            ok = all(action.get(k) == v for k, v in expected.items())
            if expected["tool"] == "calculate":
                ok = ok and calculate(action["expression"]) == 130
            if expected.get("path", "").endswith(".html"):
                content = action.get("content", "").lower()
                ok = ok and all(x in content for x in ("<html", "<style", "<h1"))
                if expected["path"] == "index.html":
                    ok = ok and "hello" in content and "world" in content
            correct += int(ok)
            if m["tokens"] and m["generation_ms"]:
                total_tokens += m["tokens"]
                total_ms += m["generation_ms"]
            if (m["tokens"] or 0) >= 64 and m["tps"] is not None and ok:
                long_speeds.append(m["tps"])
            print("PASS" if ok else "FAIL", display(json.dumps(action, ensure_ascii=False)), m)
        except Exception as exc:
            print("ERROR", display(exc))
    weighted = 1000 * total_tokens / total_ms if total_ms else None
    sustained = min(long_speeds) if long_speeds else None
    accepted = correct == len(cases) and len(long_speeds) >= 2 and sustained >= 200
    print(json.dumps({"correct": correct, "total": len(cases), "weighted_tps": weighted,
                      "successful_long_generations": len(long_speeds),
                      "minimum_long_tps": sustained, "accepted_200_tps": accepted}, indent=2))
    return 0 if accepted else 1

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8097)
    parser.add_argument("--benchmark", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Puerto inválido")
    if args.benchmark:
        return benchmark(args.port)
    workspace = Workspace(ROOT / "agent_workspace")
    print("Nano Agent |", workspace.root, "| /exit para salir")
    while True:
        try:
            prompt = input("> ").strip()
            if prompt == "/exit":
                break
            if not prompt:
                continue
            if len(prompt) > 2000:
                print("Petición demasiado larga.")
                continue
            # Explicit calculator shortcut: no inference, no eval.
            if prompt.startswith("/calc "):
                print(calculate(prompt[6:]))
                continue
            # Raw arithmetic such as 1+1 is deterministic, not delegated to the LLM.
            if re.fullmatch(r"[0-9.()+*/% \t-]+", prompt):
                print(calculate(prompt))
                continue
            action, metrics = call_model(args.port, prompt)
            print(display(execute(workspace, action, approve=confirm)))
            print("[Métricas de generación]", metrics)
        except (EOFError, KeyboardInterrupt):
            print()
            break
        except Exception as exc:
            print("Bloqueado/error:", display(exc))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())

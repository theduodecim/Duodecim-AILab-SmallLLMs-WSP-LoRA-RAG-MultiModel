"""Measure existing Hybrid context retrieval on the isolated :8093 listener."""

import argparse
from functools import partial
import json
import os
from pathlib import Path
import time

from experiment import MODEL, request
from hybrid_backend import CATALOG, EMBEDDINGS, HybridBackend
from phase5_live import call
from semantic_context import cached_embeddings, embed, retrieve_context


CASES = [
    ("weather", "meteorología y predicción de precipitaciones", "forecast", [
        {"id": "payroll", "title": "Nómina mensual"},
        {"id": "forecast", "title": "Pronóstico de lluvia"},
        {"id": "access", "title": "Permisos del equipo"},
    ]),
    ("access", "cómo entrar en la cuenta si olvidé mi contraseña", "credentials", [
        {"id": "schedule", "title": "Turnos de trabajo"},
        {"id": "credentials", "title": "Recuperación de credenciales"},
        {"id": "phones", "title": "Teléfonos internos"},
    ]),
    ("exact", "Abrí el Cuaderno de inventario", "inventory", [
        {"id": "purchase", "title": "Solicitudes de compra"},
        {"id": "inventory", "title": "Cuaderno de inventario"},
        {"id": "vendors", "title": "Catálogo de proveedores"},
    ]),
]


def main():
    token = os.environ.pop("DUODECIM_HYBRID_TOKEN", None)
    if token is None:
        _, models = request("http://127.0.0.1:8093/v1/models")
        vectorize = embed
    else:
        backend = HybridBackend(8093, token)
        _, models = backend.request(CATALOG)
        vectorize = cached_embeddings(partial(backend.request, EMBEDDINGS))
    if not any(Path(entry["id"]).name == MODEL for entry in models["data"]):
        raise RuntimeError("Unexpected embedding catalog")
    start = time.perf_counter()
    vector = vectorize("Comprobación local de dimensiones.")
    print(json.dumps({"model": MODEL, "dimensions": len(vector),
                      "first_ms": round((time.perf_counter() - start) * 1000, 1)}))
    vectorize.cache_clear()
    for name, query, expected, records in CASES:
        history = [{"role": "tool", "content": json.dumps(records)}]
        result = {"case": name, "expected": expected}
        for mode, semantic in (("lexical", False), ("combined", True), ("cached", True)):
            start = time.perf_counter()
            top = retrieve_context(query, history, top_k=1, semantic=semantic, verbose=False,
                                   embedding=vectorize)
            result[mode] = {"top": json.loads(top[0])["id"],
                            "ms": round((time.perf_counter() - start) * 1000, 2)}
        print(json.dumps(result))
    print(json.dumps({"cache": vectorize.cache_info()._asdict()}))


def shared_gateway():
    records = CASES[1][3]
    messages = [
        {"role": "user", "content": "List the guides for this space."},
        {"role": "assistant", "content": None, "tool_calls": [{
            "id": "call_guides", "type": "function",
            "function": {"name": "list_guides", "arguments": "{}"},
        }]},
        {"role": "tool", "tool_call_id": "call_guides", "content": json.dumps(records, ensure_ascii=False)},
        {"role": "assistant", "content": "The guides have been listed."},
        {"role": "user", "content": "Necesito la guía para entrar en mi cuenta si olvidé la contraseña."},
    ]
    tool = {"type": "function", "function": {"name": "read_guide", "description": "Read one guide",
            "parameters": {"type": "object", "properties": {"id": {"type": "string"}},
                           "required": ["id"], "additionalProperties": False}}}
    choice, ms = call(8092, os.environ.pop("DUODECIM_GATEWAY_TOKEN"), messages, tools=[tool],
                      tool_choice={"type": "function", "function": {"name": "read_guide"}})
    function = choice["message"]["tool_calls"][0]["function"]
    print(json.dumps({"tool": function["name"], "args": json.loads(function["arguments"]), "elapsedMs": ms}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--shared-gateway", action="store_true")
    if parser.parse_args().shared_gateway:
        shared_gateway()
    else:
        main()

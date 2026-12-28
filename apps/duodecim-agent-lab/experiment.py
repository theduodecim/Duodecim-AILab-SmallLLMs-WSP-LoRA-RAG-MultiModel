"""Paired local inference with two read-only PokeAPI tools."""

import argparse
from datetime import datetime, timezone
from hashlib import file_digest
from importlib.metadata import version
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from time import perf_counter, process_time
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


HERE = Path(__file__).resolve().parent
REVISION = "d271d5625fc09acfb6e28398584275fdbec9134f"
CHECKPOINT = HERE.parents[1] / "models" / f"laya-multilingual-{REVISION}"
WEIGHTS_SHA256 = "9d628fd971b700382ac6f65920a86f149777b2e748e0c955fb3b19695aa8f204"
MODEL = "DuodecimModel-Next-Hybrid.gguf"
TOOLS = {
    "movimiento": "Ataque de combate (battle move). Potencia (power), precisión (accuracy) o PP.",
    "criatura": "Perfil de una criatura Pokémon. Altura (height), peso (weight), tipos o habilidades.",
}
ENDPOINTS = {"movimiento": "move", "criatura": "pokemon"}
FIELDS = {
    "height": "Altura de la criatura en decímetros (height in decimetres).",
    "weight": "Peso de la criatura en hectogramos (weight in hectograms).",
    "types": "Lista de tipos elementales (elemental types).",
    "abilities": "Lista de habilidades de la criatura (abilities).",
    "power": "Potencia o fuerza base del movimiento (base power).",
    "accuracy": "Precisión del movimiento (accuracy).",
    "pp": "Puntos de poder o usos del movimiento (PP).",
}
ERROR_REVIEW = {
    "retry": "The user explicitly supplies an alternative name to look up if the first one fails.",
    "stop": "The user supplies no alternative name for a second lookup.",
}
CASES = (
    ("peso", "¿Cuál es el peso de Pikachu en hectogramos según PokeAPI? Responde solo con el número.",
     "pokemon", ["pikachu"], "weight", "60"),
    ("potencia", "What is the power of the move Thunderbolt in PokéAPI? Reply with only the number.",
     "move", ["thunderbolt"], "power", "90"),
    ("tipo", "Consulta el primer tipo de Bulbasaur y devuelve solo su nombre en inglés.",
     "pokemon", ["bulbasaur"], "types", "grass"),
    ("precision", "¿Qué precisión tiene el movimiento Tackle según PokeAPI? Responde solo con el número.",
     "move", ["tackle"], "accuracy", "100"),
    ("altura", "Look up Snorlax's height in decimetres. Return only the number.",
     "pokemon", ["snorlax"], "height", "21"),
    ("404", "Busca la altura en decímetros del Pokémon pika-404-demo. Si no existe, consulta a Eevee. Responde solo con el número.",
     "pokemon", ["pika-404-demo", "eevee"], "height", "3"),
)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = build_opener(ProxyHandler({}), NoRedirect())


def request(url, payload=None):
    body = None if payload is None else json.dumps(payload).encode()
    headers = {"Accept": "application/json", "User-Agent": "duodecim-agent-lab/0.1"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    with HTTP.open(Request(url, body, headers), timeout=15) as response:
        return response.status, json.load(response)


def schema(key, choices=None):
    value = {"type": "string"}
    if choices is not None:
        value["enum"] = list(choices)
    return {"type": "object", "properties": {key: value},
            "required": [key], "additionalProperties": False}


def resources():
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used,utilization.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=3, check=True,
        )
        return [{"vram_mib": int(memory), "gpu_pct": int(utilization)}
                for memory, utilization in (line.split(",") for line in result.stdout.splitlines())]
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


class Trial:
    def __init__(self, api, model, laya, *, complete=None):
        self.api, self.model, self.laya = api, model, laya
        self.complete = complete or (lambda body: request(f"{api}/v1/chat/completions", body))
        self.events = []

    def record(self, stage, inputs, call):
        key = {"stage": stage, "input": inputs}
        self.events.append(key)
        start = perf_counter()
        try:
            output = call()
            key["output"] = output
            return output
        except Exception as exc:
            key["error"] = f"{type(exc).__name__}: {exc}"
            raise
        finally:
            key["ms"] = round((perf_counter() - start) * 1000, 3)

    def hybrid(self, stage, instruction, state, output_schema=None):
        messages = [{"role": "system", "content": instruction},
                    {"role": "user", "content": state}]
        body = {"messages": messages, "model": self.model, "temperature": 0, "seed": 42,
                "max_tokens": 256, "chat_template_kwargs": {"enable_thinking": False}}
        if output_schema:
            body["response_format"] = {"type": "json_schema", "schema": output_schema}

        def infer():
            _, response = self.complete(body)
            return {key: response[key] for key in ("id", "choices", "usage", "timings") if key in response}

        result = self.record(f"hybrid.{stage}", {**body, "model": MODEL}, infer)
        choice = result["choices"][0]
        if choice.get("finish_reason") != "stop":
            raise ValueError(f"Hybrid did not finish {stage}: {choice.get('finish_reason')}")
        return choice["message"]["content"].strip()

    def decide(self, stage, instruction, state, options):
        if self.laya is not None:
            questions = {"decision": {"type": "choice", "instructions": instruction, "criteria": options}}
            output = self.record(f"laya.{stage}", {"state": state, "questions": questions},
                                 lambda: self.laya.predict(state, questions))
            # The lab uses the raw top choice and retains all vendor confidence/abstention fields.
            decision = output["answers"]["decision"]["choice"]
        else:
            choices = "\n".join(f"- {label}: {description}" for label, description in options.items())
            answer = self.hybrid(
                stage, f"Classify the quoted input. Return the relevant label as JSON.\n{instruction}\n{choices}",
                state, schema("decision", options),
            )
            decision = json.loads(answer)["decision"]
        if decision not in options:
            raise ValueError(f"Invalid decision: {decision!r}")
        return decision

    def lookup(self, tool, args):
        def execute():
            if (tool not in ENDPOINTS.values() or not isinstance(args, dict) or set(args) != {"name"}
                    or not isinstance(args["name"], str) or len(args["name"]) > 80
                    or not re.fullmatch(r"[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*", args["name"])):
                return {"status": "invalid_arguments"}
            name = args["name"].lower()
            url = f"https://pokeapi.co/api/v2/{tool}/{name}/"
            try:
                status, data = request(url)
            except HTTPError as error:
                error.close()
                return {"status": error.code, "url": url, "arguments": {"name": name}}
            except (TimeoutError, URLError) as error:
                return {"status": "network_error", "url": url, "error": str(error)}
            fields = ("name", "height", "weight") if tool == "pokemon" else ("name", "power", "accuracy", "pp")
            result = {key: data[key] for key in fields}
            if tool == "pokemon":
                types = sorted(data["types"], key=lambda item: item["slot"])
                result.update(types=[item["type"]["name"] for item in types],
                              abilities=[item["ability"]["name"] for item in data["abilities"]])
            return {"status": status, "url": url, "arguments": {"name": name}, "data": result}

        return self.record("tool.request", {"tool": tool, "arguments": args}, execute)

    def solve(self, prompt):
        route = self.decide(
            "route", "¿La solicitud pide datos de un ataque de combate o de una criatura Pokémon?", prompt, TOOLS,
        )
        tool = ENDPOINTS[route]

        retry_prompt = prompt
        for attempt in range(2):
            if attempt == 0:
                instruction = "Extrae el nombre principal del Pokémon o movimiento solicitado."
            else:
                instruction = "Extrae el nombre alternativo que el usuario propone para usar después del fallo."
            state = f"Solicitud: {retry_prompt}\nRecurso: {tool}"
            args = json.loads(self.hybrid(
                "arguments", f"{instruction} Devuelve un objeto JSON con name en minúsculas y con guiones.",
                state, schema("name"),
            ))
            result = self.lookup(tool, args)
            if result["status"] == 200:
                data = result["data"]
                available = {field: FIELDS[field] for field in data if field in FIELDS and data[field] is not None}
                state = f"Solicitud: {retry_prompt}\nResultado real: {json.dumps(data)}"
                field = self.decide(
                    "review", "¿Qué campo del resultado contiene el dato solicitado por el usuario?", state, available,
                )
                state = f"Solicitud: {retry_prompt}\nDato verificado ({field}): {json.dumps(data[field])}"
                return field, self.hybrid(
                    "final", "Copia el valor verificado como respuesta. Si piden el primer elemento de una lista, copia solo ese elemento.",
                    state,
                )
            elif result["status"] in (404, "invalid_arguments") and attempt == 0:
                state = f"User request: {prompt}\nFailed lookup: {json.dumps(args)} (status {result['status']})."
                verdict = self.decide(
                    "review", "Does the user explicitly name a backup to try after a failed lookup?", state, ERROR_REVIEW,
                )
                if verdict == "retry":
                    failed_name = args.get("name") if isinstance(args, dict) else None
                    if isinstance(failed_name, str) and failed_name:
                        pattern = rf"(?<![\w-]){re.escape(failed_name)}(?![\w-])"
                        retry_prompt = re.sub(pattern, "[descartado]", prompt, flags=re.IGNORECASE)
                    continue
            return None, self.hybrid("final", "Comunica el estado de la consulta en una frase.",
                                     "Estado: no se pudo verificar el dato solicitado.")


def sha256(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8091)
    parser.add_argument("--checkpoint", type=Path, default=CHECKPOINT)
    parser.add_argument("--case", choices=[case[0] for case in CASES])
    parser.add_argument("--output", type=Path, required=True, help="New JSONL file for this run")
    args = parser.parse_args()
    api = f"http://127.0.0.1:{args.port}"
    with args.output.open("x", encoding="utf-8") as log:
        def emit(entry):
            print(json.dumps(entry, ensure_ascii=False, allow_nan=False), file=log, flush=True)

        try:
            _, model_list = request(f"{api}/v1/models")
            _, props = request(f"{api}/props")
            model = next(item["id"] for item in model_list["data"]
                         if Path(item["id"]).name == MODEL)
            os.environ["HF_HUB_OFFLINE"] = "1"
            import laya
            import torch

            checkpoint = args.checkpoint.resolve()
            weights_hash = sha256(checkpoint / "model.safetensors")
            if weights_hash != WEIGHTS_SHA256:
                raise ValueError(f"Unexpected multilingual checkpoint SHA-256: {weights_hash}")
            torch.set_num_threads(4)
            start = perf_counter()
            agent = laya.load(str(checkpoint), device="cpu")
            load_ms = round((perf_counter() - start) * 1000, 3)
            emit({"type": "run", "utc": datetime.now(timezone.utc).isoformat(),
                  "hybrid": MODEL, "hybrid_sha256": sha256(Path(model)) if Path(model).is_file() else None,
                  "llama_cpp": props.get("build_info"), "laya": version("laya"),
                  "checkpoint_revision": REVISION, "laya_weights_sha256": weights_hash,
                  "laya_device": "cpu", "laya_threads": torch.get_num_threads(),
                  "laya_load_ms": load_ms,
                  "python": sys.version.split()[0], "pytorch": version("torch"),
                  "transformers": version("transformers")})
        except Exception as exc:
            emit({"type": "setup_error", "error": f"{type(exc).__name__}: {exc}"})
            raise

        for index, (case, prompt, tool, names, expected_field, expected) in enumerate(CASES):
            if args.case is not None and case != args.case:
                continue
            modes = [("hybrid", None), ("hybrid+laya", agent)]
            if index % 2:
                modes.reverse()
            for mode, router in modes:
                trial = Trial(api, model, router)
                gpu_before = resources()
                start, cpu_start = perf_counter(), process_time()
                field, final, error = None, None, None
                try:
                    field, final = trial.solve(prompt)
                except Exception as exc:
                    error = f"{type(exc).__name__}: {exc}"
                elapsed = round((perf_counter() - start) * 1000, 3)
                cpu_ms = round((process_time() - cpu_start) * 1000, 3)
                calls = [entry for entry in trial.events if entry["stage"] == "tool.request"]
                path_ok = ([(call["input"]["tool"], call.get("output", {}).get("arguments")) for call in calls]
                           == [(tool, {"name": name}) for name in names]
                           and [call.get("output", {}).get("status") for call in calls]
                           == ([404, 200] if len(names) == 2 else [200]))
                success = path_ok and field == expected_field and final.casefold() == expected
                model_ms = {
                    name: round(sum(event["ms"] for event in trial.events
                                    if event["stage"].startswith(name + ".")), 3)
                    for name in ("hybrid", "laya")
                }
                emit({"type": "trial", "case": case, "mode": mode, "prompt": prompt,
                      "expected": expected, "expected_path": {"tool": tool, "names": names},
                      "path_ok": path_ok, "field": field, "expected_field": expected_field, "success": success,
                      "final": final, "error": error, "model_ms": model_ms,
                      "total_ms": elapsed, "runner_cpu_ms": cpu_ms, "gpu_before": gpu_before,
                      "gpu_after": resources(), "events": trial.events})
                print(f"{case:10} {mode:11} {str(success):5} {elapsed:8.1f} ms {final or error}", flush=True)


if __name__ == "__main__":
    main()

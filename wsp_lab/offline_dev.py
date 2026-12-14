"""Run dev prompts through llama-completion when loopback HTTP is unavailable."""
from concurrent.futures import ThreadPoolExecutor
import argparse
import json
import os
import re
import subprocess
from pathlib import Path

import lab

OUT = lab.ROOT / "benchmarks"
BASE = OUT / "baseline-dev-20261214-003755-460800/results.json"
CLI = lab.DEFAULT_ENGINE / "llama-completion.exe"
DEV = Path(__file__).with_name("dev.json")
PATCH = Path(__file__).parent


def generate(model, prompt, layers):
    args = [str(CLI), "-m", str(model), "-ngl", layers, "-fa", "on", "-c", "2048",
            "--temp", "0", "--seed", "42", "-n", "256", "--color", "off",
            "--no-display-prompt", "--no-warmup", "--jinja", "-cnv", "-st", "-lv", "4", "-p", prompt]
    p = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=240)
    log = p.stderr.decode("utf-8", "replace")
    if p.returncode or (layers == "99" and "CUDA0" not in log):
        raise RuntimeError(log[-1600:])
    raw = p.stdout.decode("utf-8").replace("\r\n", "\n")
    end = " [end of text]\n\n\n"
    if not raw.endswith(end):
        raise ValueError(f"Unexpected CLI framing or truncation: {raw!r}")
    count = re.search(r"prompt eval time\s*=.*?/\s*(\d+) tokens", log)
    return raw[:-len(end)], int(count[1])


def run(cpu, version):
    baseline = json.loads(BASE.read_text(encoding="utf-8"))
    cases = json.loads(DEV.read_text(encoding="utf-8"))
    patch = json.loads((PATCH / f"wsp-{version}.json").read_text(encoding="utf-8"))
    if lab.sha256(DEV) != baseline["meta"]["dataset_sha256"] or len(cases) != 100:
        raise ValueError("Unexpected dev file")
    if any(any(row[k] != v for k, v in case.items())
           for case, row in zip(cases, baseline["cases"])):
        raise ValueError("Different cases")
    device = "cpu" if cpu else "cuda"
    if cpu:
        os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
    else:
        cache = OUT / "cuda-cache"
        cache.mkdir(exist_ok=True)
        os.environ["CUDA_CACHE_PATH"] = str(cache)
    results = {}
    for label, name, sha in [("control", lab.DEFAULT_MODEL.name, patch["original"]),
                             (version, patch["model"], patch["sha256"])]:
        model = lab.DEFAULT_MODEL.with_name(name)
        if lab.sha256(model) != sha:
            raise ValueError("Unexpected model")
        dest = OUT / f"offline-{label}-{device}.jsonl"
        config = dict(model_sha256=sha, engine_sha256=lab.sha256(CLI),
                      dataset_sha256=lab.sha256(DEV), device=device)
        rows = [json.loads(line) for line in dest.read_text(encoding="utf-8").splitlines()] if dest.exists() else []
        if any(r["id"] != c["id"] or r["config"] != config for r, c in zip(rows, cases)):
            raise ValueError("Stale checkpoint")
        pending = cases[len(rows):]
        def complete(case):
            return generate(model, case["prompt"], "0" if cpu else "99")

        with ThreadPoolExecutor(max_workers=1 if cpu else 3) as pool:
            for case, (answer, tokens) in zip(pending, pool.map(complete, pending)):
                strict, relaxed = lab.score(case, answer)
                row = dict(id=case["id"], config=config, answer=answer,
                           correct=strict, relaxed=relaxed, prompt_tokens=tokens)
                with dest.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(row, ensure_ascii=False) + "\n")
                rows.append(row)
                if len(rows) % 10 == 0 or len(rows) == 1:
                    print(label, len(rows), sum(r["correct"] for r in rows), flush=True)
        if len(rows) != len(cases):
            raise ValueError("Invalid checkpoint length")
        for case, row in zip(cases, rows):
            if lab.score(case, row["answer"]) != (row["correct"], row["relaxed"]):
                raise ValueError("Checkpoint score mismatch")
        results[label] = rows
        print(label, "equal to baseline", sum(r["answer"] == b["answer"]
              for r, b in zip(rows, baseline["cases"])), flush=True)

    control, candidate = results["control"], results[version]
    if any(a["prompt_tokens"] != b["prompt_tokens"] for a, b in zip(control, candidate)):
        raise ValueError("Prompt lengths differ")
    report = {"device": device, "cli_sha256": config["engine_sha256"],
              "dataset_sha256": config["dataset_sha256"], "version": version}
    for label, rows in results.items():
        report[label] = {
            "model_sha256": rows[0]["config"]["model_sha256"],
            "strict": sum(r["correct"] for r in rows),
            "relaxed": sum(r["relaxed"] for r in rows),
            "by_category": {
                cat: sum(r["correct"] for r, c in zip(rows, cases) if c["category"] == cat)
                for cat in sorted({c["category"] for c in cases})},
            "fenced_json": sum(chr(96)*3 in r["answer"] for r, c in zip(rows, cases)
                               if c["kind"] == "json")}
    for key, old, new in [("gained", False, True), ("lost", True, False)]:
        report[key] = [a["id"] for a, b in zip(control, candidate)
                       if (a["correct"], b["correct"]) == (old, new)]
    report["changed_answers"] = [a["id"] for a, b in zip(control, candidate)
                                 if a["answer"] != b["answer"]]
    print(json.dumps(report, indent=2))
    (OUT / f"offline-{version}-{device}.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cpu", action="store_true")
    parser.add_argument("--version", choices=["v1", "v2"], default="v1")
    args = parser.parse_args()
    run(args.cpu, args.version)

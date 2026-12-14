"""Persist one portable, offline snapshot after each complete evaluation."""
import csv, io, json
from experiment import HERE, S, TOTAL, read, save, wsp

def rank(e):
    d=e["diagnostics"]
    return (e["eligible"],e["strict"],e["counts"]["math"],-len(e["vs_control"]["lost"]),
            d["variables"],d["markdown"],d["tools"],e["relaxed"],-e["weights"],e["tg"])

def publish(entries,ref):
    ranking=sorted(entries,key=lambda x:rank(entries[x]),reverse=True)
    freeze=read(HERE/"frozen.json") if (HERE/"frozen.json").exists() else None
    winner=freeze["id"] if freeze else ranking[0]
    report=dict(checkpoint="d6b8dca",parameters=TOTAL,bytes=229312224,
                dataset_sha256=ref["dataset_sha256"],cli_sha256=ref["cli_sha256"],
                best=winner,ranking=ranking,models=list(entries.values()),freeze=freeze,
                validation=read(HERE/"validation-results.json") if (HERE/"validation-results.json").exists() else None)
    if report["validation"] and (HERE/"validation-outputs.json").exists():
        # Secondary analysis uses the same lab scoring on the recorded text.
        # Strict outcomes and frozen selection stay untouched.
        import lab
        cases=read(HERE/"validation.json")
        output=read(HERE/"validation-outputs.json")
        diagnostic={}
        for v,answers in output.items():
            diagnostic[v]={}
            for case in cases:
                if case.get("kind") not in ("integer","json"):
                    continue
                ids=diagnostic[v].setdefault(case["category"],[])
                if lab.score(case,answers[case["id"]])[1]:
                    ids.append(case["id"])
        report["secondary"]=diagnostic
    save(HERE/"evolution.json",report)
    buf=io.StringIO()
    writer=csv.writer(buf)
    cats=["math","logic","instruction","text"]
    writer.writerow(["version","parent","rank","status","eligible","dev_pct","relaxed_pct",*cats,
                     "tg256","tg_sd","pp512","pp_sd","weights","weight_pct","tensors","markdown_3",
                     "variables_4","tools_4","valid_json_10","delta_parent_pp","delta_control_pp","gained_parent","lost_parent",
                     "gained_control","lost_control","hypothesis","sha256","file"])
    progress=wsp.ROOT/"WSP_PROGRESS.md"
    section="## Session 2"
    prefix=progress.read_text(encoding="utf-8").split(section)[0].rstrip()
    log=[prefix,"",section,"","Base d6b8dca. Se conserva el histórico de la sesión 1. Evaluación CUDA con llama-completion b12977, 100 casos de desarrollo, lab.score sin cambios. Velocidad tg256 con cinco repeticiones. Los diagnósticos adicionales no suman puntos a desarrollo.","",
         "| Modelo | Padre | Dev | Mat. | Lóg. | Instr. | Esp. | tg256 | Pesos | Δ padre | Estado |",
         "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|"]
    detail=[]
    for v,e in entries.items():
        c=e["counts"]
        a,b=e["vs_parent"],e["vs_control"]
        d=e["diagnostics"]
        writer.writerow([v,e["parent"],ranking.index(v)+1,e["status"],e["eligible"],e["strict"],e["relaxed"],
            *[c[k] for k in cats],e["tg"],e["tg_sd"],e["pp"],e["pp_sd"],e["weights"],f'{e["pct"]:.9f}',
            " | ".join(e["tensors"]),d["markdown"],d["variables"],d["tools"],d["valid_json"],a["delta"],b["delta"],
            *[" ".join(x[k]) for x in [a,b] for k in ["won","lost"]],e["hypothesis"],e["sha256"],e["file"]])
        log.append(f'| {v} | {e["parent"] or "—"} | {e["strict"]} | {c["math"]} | {c["logic"]} | {c["instruction"]} | {c["text"]} | {e["tg"]} | {e["weights"]} | {a["delta"]:+} | {e["status"]} |')
        if v not in ["control","v1","v2"]:
            detail.extend(["",f"### {v} · {e['status']}","",e["hypothesis"],"",
                f'Ganancias frente al padre {", ".join(a["won"]) or "ninguna"}. Pérdidas {", ".join(a["lost"]) or "ninguna"}.',
                f'JSON válido {d["valid_json"]}/10, Markdown {d["markdown"]}/3, variables {d["variables"]}/4, herramientas {d["tools"]}/4. SHA-256 `{e["sha256"]}`.'])
    (HERE/"evolution.csv").write_text(buf.getvalue(),encoding="utf-8-sig",newline="")
    log+=detail+["","### Continuación","",f"Mejor candidato **{winner}**. Intervenciones completadas {len(entries)-3}/10.",
        "Ejecutar `py wsp_lab/experiment.py vN` para retomar una receta registrada en `wsp_lab/recipes.json`. Los manifiestos wsp-vN.json guardan el padre, las escalas y los offsets. Las trazas están en benchmarks/session2. Para regenerar los informes usar `py wsp_lab/tracker.py`.",""]
    if freeze:
        log+=["Selección congelada en frozen.json. Sin ajustes posteriores.",""]
    if report["validation"]:
        log+=["Validación separada en validation-results.json. Véase SESSION2.md para la interpretación.",""]
    progress.write_text("\n".join(log),encoding="utf-8")
    template=HERE/"dashboard.html.in"
    html=template.read_text(encoding="utf-8-sig")
    (HERE/"evolution.html").write_text(html.replace("__DATA__",json.dumps(report,ensure_ascii=False).replace("</","<\\/")),encoding="utf-8")
    print("Tracker",[(v,entries[v]["strict"]) for v in ranking],"best",winner,flush=True)

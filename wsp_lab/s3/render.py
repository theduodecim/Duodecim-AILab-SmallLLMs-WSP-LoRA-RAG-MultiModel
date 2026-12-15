"""Portable dashboard and evidence table. No external assets or runtime dependencies."""
from runtime import H,read,save
import csv,html,io,json

def publish(results):
    freeze=read(H/"selection.json") if (H/"selection.json").exists() else None
    final=read(H/"confirmation.json") if (H/"confirmation.json").exists() else None
    categories=list(results["v10"]["by_group"])
    buf=io.StringIO()
    w=csv.writer(buf)
    w.writerow(["modelo","padre","histórico","mat","log","instr","esp","estricto","semántico","formato","cobertura_pct","factual_pct","conflictos","omisiones","extra","tg256","sd","pesos","porcentaje","deltaV10_pp","elegible",*categories,"sha256"])
    def pct(x):return round(x*100,2)
    def line(e):return " / ".join(str(e["categories"][k]) for k in ["math","logic","instruction","text"])
    for v,e in results.items():
        w.writerow([v,e["parent"],e["history"],*line(e).split(" / "),e["strict"],e["semantic"],e["format"],pct(e["coverage"]),pct(e["factual"]),e["conflict"],e["omitted"],e["unverified"],e["tg"],e["tg_sd"],e["weights"],round(e["weights"]*100/354483968,7),e["paired"]["v10"]["pp"],e["eligible"],*[pct(e["by_group"][k]["coverage"]) for k in categories],e["sha256"]])
    (H/"ranking.csv").write_text(buf.getvalue(),encoding="utf-8-sig",newline="")
    active=freeze["id"] if freeze else "v10"
    selected=results[active]
    data=dict(models=results,categories=categories,selection=freeze,confirmation=final,selected=active)
    template=H/"page.template"
    if template.exists():
        (H/"index.html").write_text(template.read_text(encoding="utf-8-sig").replace("__DATA__",json.dumps(data,ensure_ascii=False).replace("</","<\\/")),encoding="utf-8")
    log=["# Evolución de la sesión 3","","Base 424da0e · checkpoint anterior b36751c · 100 casos históricos por HTTP y 36 tareas adicionales. Todos los ensayos parten de V10.","",
         "| Versión | Hist. | Mat / Lóg / Instr / Esp | Estrictos | Cobertura | Conflictos | tg256 |",
         "|---|---:|---|---:|---:|---:|---:|"]
    for v,e in results.items():
        log.append(f'| {v} | {e["history"]} | {line(e)} | {e["strict"]} | {pct(e["coverage"])} % | {e["conflict"]} | {e["tg"]} |')
    for v,e in list(results.items())[2:]:
        pair=e["paired"]["v10"]
        log+=["",f"## {v}","",e["hypothesis"],"",
              f'{e["weights"]} pesos efectivos frente a V0. Δ cobertura {pair["pp"]:+.2f} pp. Casos estrictos ganados {", ".join(pair["won"]) or "ninguno"}. Perdidos {", ".join(pair["lost"]) or "ninguno"}.',
              f'[Manifiesto](manifest-{v}.json) · [Respuestas](dev-{v}.json) · SHA-256 '+e["sha256"]]
    if freeze:
        log+=["","## Selección","",f'Congelada {active} para contraste. Elegible antes de confirmar: {freeze["eligible"]}.']
    if final:
        log+=["","Ver [confirmación independiente](confirmation.json)."]
    (H/"PROGRESS.md").write_text("\n".join(log)+"\n",encoding="utf-8")

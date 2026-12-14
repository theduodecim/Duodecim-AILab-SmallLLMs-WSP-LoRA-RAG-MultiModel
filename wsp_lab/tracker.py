"""Recompute session summaries only from completed, hash-bound local runs."""
import hashlib, json, re
from experiment import HERE, S, OUT, TOTAL, DEV, devfile, infer, lines, manifest, model, read, save, verify
import lab

CATS = ["math","logic","instruction","text"]
OLD = ["control","v1","v2"]
def probes():
    markdown=read(HERE/"wsp-results.json")["markdown_probes"][::2]
    rows=[dict(id=f"md{i}", prompt=m["prompt"]) for i,m in enumerate(markdown)]
    for i,(x,y) in enumerate([(2,5),(7,3),(6,9),(8,4)]):
        rows.append(dict(id=f"var{i}",prompt=f"x = {x}, y = {y}. Primero x = x + y. Después y = x - y. ¿Cuánto vale y ahora? Responde solo con el entero.",kind="integer",expected=str(x)))
    for i,(request,name) in enumerate([
        ("Busca un archivo llamado informe.txt","buscar"),("¿Cuánto es 48 por 31?","calcular"),
        ("Consulta la temperatura de Córdoba","clima"),("Agenda una cita el jueves","agenda")]):
        rows.append(dict(id=f"tool{i}",prompt="Herramientas disponibles: calcular, clima, agenda, buscar. Elige una para esta solicitud y devuelve solo su nombre exacto. "+request,kind="literal",expected=name))
    return rows

def diagnostics(v):
    cases=probes()
    tag=hashlib.sha256(json.dumps(cases,sort_keys=True).encode()).hexdigest()
    rows=infer(v,cases,S/f"{v}-probes.jsonl",tag)
    md=sum(r["answer"].count(chr(96)*3)>=2 for r in rows[:3])
    save(S/f"{v}-diag.json",dict(markdown=md,variables=sum(r["correct"] for r in rows[3:7]),
        tools=sum(r["correct"] for r in rows[7:]),truncated=sum(r["truncated"] for r in rows),
        sha=tag,model=manifest(v)["sha256"]))

def speed(v):
    path=(OUT/("control-direct-bench.txt" if v=="control" else f"wsp-{v}-bench.txt")) if v in OLD else S/f"{v}-bench.txt"
    raw=path.read_text(encoding="utf-8",errors="replace")
    def get(key):
        line=next(l for l in raw.splitlines() if key in l and "CUDA" in l)
        a,b=re.findall(r"\d+\.\d+",line.split("|")[-2])
        return float(a),float(b)
    return dict(zip(["tg","tg_sd","pp","pp_sd"],get("tg256")+get("pp512")))

def refresh():
    from dashboard import publish
    ref=verify()
    cases=read(DEV)
    entries={}
    for v in OLD+[f"v{i}" for i in range(3,13)]:
        if not (S/f"{v}-diag.json").exists():
            continue
        m=manifest(v)
        rows=lines(devfile(v))
        if len(rows)!=len(cases) or len(cases)!=100:
            raise ValueError(v)
        for c,r in zip(cases,rows):
            cfg=r["config"]
            if (c["id"]!=r["id"] or cfg["model_sha256"]!=m["sha256"] or
                cfg["dataset_sha256"]!=ref["dataset_sha256"] or cfg["engine_sha256"]!=ref["cli_sha256"] or
                (r["correct"],r["relaxed"])!=lab.score(c,r["answer"])):
                raise ValueError(r["id"])
        correct=[r["id"] for r in rows if r["correct"]]
        counts={k:sum(r["correct"] for r,c in zip(rows,cases) if c["category"]==k) for k in CATS}
        diag=read(S/f"{v}-diag.json")
        if diag["model"]!=m["sha256"]:
            raise ValueError("Diagnostic model mismatch")
        valid=0
        for r,c in zip(rows,cases):
            if c["kind"]=="json":
                try:
                    valid+=int(isinstance(lab.strict_json(r["answer"].strip()),(list,dict)))
                except (TypeError,ValueError):
                    pass
        diag["valid_json"]=valid
        parent=m.get("parent",None if v=="control" else "control")
        e=dict(id=v,parent=parent,sha256=m["sha256"],file=model(v).name,strict=len(correct),
               relaxed=sum(r["relaxed"] for r in rows),counts=counts,correct=correct,
               weights=m["changed_weights"],pct=m["changed_weights"]*100/TOTAL,
               tensors=sorted({x.get("tensor","token_embd.weight") for x in m["edits"]}),
               hypothesis=m.get("hypothesis",{"control":"Original Q4_K_M sin cambios.",
               "v1":"Reducir un 20 % la escala del delimitador Markdown para producir JSON sin envoltura.",
               "v2":"Reducir un 10 % las ganancias de consulta tardías para evitar copiar distractores."}.get(v)),
               diagnostics=diag,**speed(v))
        for key,against in [("vs_control","control"),("vs_parent",parent)]:
            other=entries.get(against,e)
            e[key]=dict(delta=e["strict"]-other["strict"],speed=round(e["tg"]-other["tg"],2),
                        won=sorted(set(correct)-set(other["correct"])),lost=sorted(set(other["correct"])-set(correct)))
        if parent:
            base=lines(devfile(parent))
            if any(x["prompt_tokens"]!=y["prompt_tokens"] for x,y in zip(base,rows)):
                raise ValueError("Different prompt token counts")
            e["changes"]={k:sum(x["answer"]!=y["answer"] for x,y,c in zip(base,rows,cases) if c["category"]==k) for k in CATS}
        e["eligible"]=e["tg"]>=200 and counts["logic"]>=21
        e["status"]=("control" if v=="control" else "descartado" if not e["eligible"] else
                     "mejora" if e["vs_parent"]["delta"]>0 else "retroceso" if e["vs_parent"]["delta"]<0 else "empate")
        entries[v]=e
    if not entries:
        return
    # Keep model outputs independently auditable without checking in large files.
    # For each candidate, store only deviations from the control by case ID.
    base={r["id"]:r["answer"] for r in lines(devfile("control"))}
    evidence=dict(dataset=ref["dataset_sha256"],cli=ref["cli_sha256"],control=base,
                  probes=probes(),models={})
    for v,e in entries.items():
        delta={r["id"]:r["answer"] for r in lines(devfile(v)) if base[r["id"]]!=r["answer"]}
        diag=lines(S/f"{v}-probes.jsonl")
        evidence["models"][v]=dict(sha256=e["sha256"],replacements=delta,
            diagnostics={r["id"]:r["answer"] for r in diag},
            truncated=[r["id"] for r in diag if r["truncated"]],
            framing={r["id"]:(S/f"{v}-{r['id']}-framing.txt").read_text(encoding="utf-8") for r in diag if r["truncated"]})
    save(HERE/"evolution-outputs.json",evidence)
    publish(entries,ref)

if __name__=="__main__":
    refresh()


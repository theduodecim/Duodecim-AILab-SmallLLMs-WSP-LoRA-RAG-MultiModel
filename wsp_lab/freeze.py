"""Pin exactly one candidate before collecting any independent responses."""
import json
from experiment import HERE, S, model, manifest, read, lab, save, verify, DEV, CLI
from tracker import refresh

def freeze():
    verify()
    refresh()
    results=read(HERE/"evolution.json")
    models=results["models"]
    if len(models)!=13 or results["validation"]:
        raise ValueError("Requires the complete ten-trial sequence before validation")
    name=results["ranking"][0]
    choice=next(e for e in models if e["id"]==name)
    if not choice["eligible"] or lab.sha256(model(name))!=choice["sha256"]:
        raise ValueError("Frozen model must be eligible and verified")
    record=dict(id=name,sha256=choice["sha256"],parent=choice["parent"],dev=choice["strict"],
                control=manifest("control")["sha256"],cli=lab.sha256(CLI),dataset=lab.sha256(DEV),
                ranking=results["ranking"],development_csv_sha256=lab.sha256(HERE/"evolution.csv"),
                recipes_sha256=lab.sha256(HERE/"recipes.json"))
    dest=HERE/"frozen.json"
    if not dest.exists():
        with dest.open("x",encoding="utf-8") as f:
            json.dump(record,f,ensure_ascii=False,indent=2)
            f.write("\n")
    elif read(dest)!=record:
        raise ValueError("Refusing to change a frozen candidate")
    refresh()
    print("Frozen",name,record["sha256"])

if __name__=="__main__":
    freeze()

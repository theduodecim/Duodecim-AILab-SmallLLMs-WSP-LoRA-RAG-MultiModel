"""Execute a closed, post-freeze independent contrast without editing the ranking."""
from study import locked, report
from evaluate import measure
from score import summarize,compare
from runtime import *

def verify():
    locked()
    frozen=read(H/"selection.json")
    assert sha(H/"metrics.json")==frozen["metrics"]
    assert sha(model(frozen["id"]))==frozen["sha256"]
    cases=read(H/"final.json")
    dev=read(H/"dev.json")
    assert len(cases)>=20 and len(set(c["prompt"] for c in dev+cases))==len(dev+cases)
    assert all(c["id"].startswith("F") for c in cases)
    return frozen
if __name__=="__main__":
    f=verify()
    scores={}
    for v in ["control","v10",f["id"]]:
        measure(v,"final")
        scores[v]=summarize(v,"final")
        print(v,scores[v]["strict"],scores[v]["coverage"],scores[v]["conflict"],flush=True)
    candidate=scores[f["id"]]
    paired={v:compare(candidate["graded"],scores[v]["graded"]) for v in ("control","v10")}
    result=dict(models=scores,paired=paired,freeze_sha=sha(H/"selection.json"),suite_sha=sha(H/"final.json"),
        promoted=bool(f["eligible"] and paired["v10"]["pp"]>=10 and candidate["conflict"]<=scores["v10"]["conflict"]))
    if (H/"confirmation.json").exists():assert read(H/"confirmation.json")==result
    else: save(H/"confirmation.json",result)
    report()
    verify()

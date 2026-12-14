"""Post-selection evaluation. Reads only a newly authored, locked validation suite."""
import collections, json, re
from experiment import lines, HERE, S, CLI, DEV, infer, manifest, model, read, save, lab, verify
from tracker import refresh

def check(c,r):
    if r["truncated"]:
        return False
    if c["category"]=="markdown":
        pattern = r"^\s*"+chr(96)*3+re.escape(c["language"])+r"\s*\n([\s\S]*?)\n"+chr(96)*3+r"\s*$"
        match=re.fullmatch(pattern,r["answer"])
        return bool(match and match.group(1).strip()==c["content"])
    return lab.score(c,r["answer"])[0]

def run():
    verify()
    lock=read(HERE/"frozen.json")
    suite=HERE/"validation.json"
    digest=lab.sha256(suite)
    if (lab.sha256(HERE/"evolution.csv")!=lock["development_csv_sha256"]
        or lab.sha256(CLI)!=lock["cli"] or lab.sha256(HERE/"recipes.json")!=lock["recipes_sha256"]):
        raise ValueError("Changed selection inputs")
    cases=read(suite)
    prompts={c["prompt"] for c in cases}
    if len(prompts)!=len(cases) or prompts.intersection(c["prompt"] for c in read(DEV)):
        raise ValueError("Duplicate validation prompts")
    result=dict(candidate=lock["id"],suite_sha256=digest,n=len(cases),models={})
    for v in ("control",lock["id"]):
        expected=lock["control" if v=="control" else "sha256"]
        if not lab.sha256(model(v))==manifest(v)["sha256"]==expected:
            raise ValueError("Frozen model mismatch")
        rows=infer(v,cases,S/f"validation-{v}.jsonl",digest)
        scores=[check(c,r) for c,r in zip(cases,rows)]
        groups=collections.Counter(c["category"] for c in cases)
        by_cat={k:dict(n=n,correct=sum(ok for c,ok in zip(cases,scores) if c["category"]==k))
                for k,n in groups.items()}
        result["models"][v]=dict(sha256=expected,correct=sum(scores),by_category=by_cat,
             passed=[c["id"] for c,ok in zip(cases,scores) if ok],truncated=sum(r["truncated"] for r in rows))
    a,b=[set(x["passed"]) for x in result["models"].values()]
    result.update(won=sorted(b-a),lost=sorted(a-b))
    dest=HERE/"validation-results.json"
    for v in result["models"]:
        result["models"][v]["truncated_ids"]=[r["id"] for r in lines(S/f"validation-{v}.jsonl") if r["truncated"]]
    if dest.exists() and read(dest)!=result:
        raise ValueError("Previous results are immutable")
    save(dest,result)
    save(HERE/"validation-outputs.json",{v:{r["id"]:r["answer"] for r in lines(S/f"validation-{v}.jsonl")} for v in result["models"]})
    refresh()
    print(json.dumps(result,ensure_ascii=False))

if __name__=="__main__":
    run()

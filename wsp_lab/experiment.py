"""Session 2. Deterministic local edits, one process per dev prompt, fixed llama.cpp CLI."""
import argparse, hashlib, json, math, os, re, struct, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import lab, wsp
from offline_dev import CLI, DEV, generate, OUT

HERE = Path(__file__).parent
S = OUT / "session2"
S.mkdir(exist_ok=True)
os.environ["CUDA_CACHE_PATH"] = str(OUT / "cuda-cache")
TOTAL = 354483968
def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def save(path, obj):
    data = json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(data, encoding="utf-8")
    tmp.replace(path)

def lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []

def model(v):
    return wsp.SOURCE if v == 'control' else wsp.SOURCE.with_name(f"Duodecim-LFM-350M-WSP-{v}.gguf")

def manifest(v):
    if v == "control":
        return dict(sha256=wsp.SHA, changed_weights=0, edits=[])
    return read(HERE / f"wsp-{v}.json")

def devfile(v):
    return OUT / f"offline-{v}-cuda.jsonl" if v in ("control","v1","v2") else S / f"{v}.jsonl"

def verify():
    ref = read(HERE / "wsp-results.json")["v1"]
    if lab.sha256(CLI)!=ref["cli_sha256"] or lab.sha256(DEV)!=ref["dataset_sha256"]:
        raise RuntimeError("CLI or dev changed. Re-establish control first.")
    return ref

def build(v, parent, hypothesis, recipe):
    if v not in [f"v{i}" for i in range(3,13)]:
        raise ValueError(v)
    if (HERE/"frozen.json").exists() and not (HERE/f"wsp-{v}.json").exists():
        raise ValueError("No new trials after freeze")
    data=bytearray(model(parent).stat().st_size)
    with model(parent).open("rb") as f:
        f.readinto(data)
    pm = manifest(parent)
    if hashlib.sha256(data).hexdigest()!=pm["sha256"] or len(data)!=229312224:
        raise ValueError("Parent hash or size")
    with wsp.SOURCE.open("rb") as f:
        meta,t = wsp.parse(f)
    if sum(math.prod(s) for s,_,_ in t.values())!=TOTAL:
        raise ValueError("Parameter count")
    # Keep a map of cumulative changed runs versus the original. Repeated edits
    # replace a full run, never add the same coefficients to the count twice.
    changes = {e['offset']:{**e, "tensor":e.get("tensor", "token_embd.weight")}
               for e in pm["edits"]}
    touched = []
    with wsp.SOURCE.open('rb') as source:
        for op in recipe:
            kind, target, factor = op[:3]
            if kind=="norm":
                shape, typ, off = t[target]
                assert typ==0 and len(shape)==1
                source.seek(off)
                fmt = f"<{shape[0]}f"
                old = struct.unpack(fmt, source.read(4*shape[0]))
                vals = [x*factor for x in old]
                struct.pack_into(fmt,data,off,*vals)
                new = struct.unpack_from(fmt,data,off)
                changes[off]=dict(tensor=target,offset=off,changed=sum(x!=y for x,y in zip(old,new)),factor=factor)
                touched.append(target)
            elif kind=="row":
                key = "token_embd.weight"
                row = meta["tokenizer.ggml.tokens"].index(target)
                assert t[key][:2]==((1024,65536),14)
                for b in range(4):
                    pos = t[key][2]+(row*4+b)*210
                    source.seek(pos)
                    block = source.read(210)
                    before = struct.unpack_from("<e",block,208)[0]
                    off = pos+208
                    struct.pack_into("<e",data,off,before*factor)
                    new = struct.unpack_from("<e",data,off)[0]
                    changes[off]=dict(tensor=key,offset=off,row=row,before=before,after=new,
                                      changed=wsp.q6_nonzero(block) if new!=before else 0)
                touched.append(key)
            else:
                from mechanisms import apply
                apply(op, source, data, meta, t, changes, touched)
    digest = hashlib.sha256(data).hexdigest()
    if digest==pm["sha256"]:
        raise ValueError("No change")
    out = model(v)
    if not out.exists():
        with out.open("xb") as f:
            f.write(data)
    del data
    if lab.sha256(out)!=digest:
        raise ValueError("Different variant already exists")
    info=dict(version=v,model=out.name,parent=parent,parent_sha256=pm["sha256"],
              sha256=digest,original=wsp.SHA,bytes=out.stat().st_size,parameters=TOTAL,
              hypothesis=hypothesis,recipe=recipe,touched=sorted(set(touched)),
              changed_weights=sum(x["changed"] for x in changes.values()),edits=list(changes.values()))
    path=HERE/f"wsp-{v}.json"
    if path.exists() and read(path)!=info:
        raise ValueError("Conflicting manifest")
    save(path,info)
    print(v,digest,info['changed_weights'],flush=True)

def infer(v, cases, dest, tag):
    cfg=dict(model_sha256=manifest(v)['sha256'],engine_sha256=lab.sha256(CLI),
             dataset_sha256=tag,device="cuda")
    rows=lines(dest)
    if len(rows)>len(cases) or any(r["id"]!=c["id"] or r["config"]!=cfg for r,c in zip(rows,cases)):
        raise ValueError("Invalid existing checkpoint")
    pending=cases[len(rows):]
    def compute(case):
        try:
            answer, count = generate(model(v),case["prompt"],"99")
            truncated = False
        except ValueError as exc:
            if "Unexpected CLI framing or truncation" not in str(exc):
                raise
            # Never credit a response without a verified end marker.
            answer,count,truncated="",None,True
            (S/f"{v}-{case['id']}-framing.txt").write_text(str(exc),encoding="utf-8")
        strict,relaxed = lab.score(case,answer) if "kind" in case else (None,None)
        return dict(id=case["id"],config=cfg,answer=answer,prompt_tokens=count,
                    correct=strict,relaxed=relaxed,truncated=truncated)
    with ThreadPoolExecutor(max_workers=3) as pool:
        for row in pool.map(compute,pending):
            with dest.open('a',encoding='utf-8') as f:
                f.write(json.dumps(row,ensure_ascii=False)+"\n")
            rows.append(row)
            if len(rows)%20==0:
                print(v,len(rows),sum(bool(r["correct"]) for r in rows),flush=True)
    return rows

def bench(v):
    path=S/f"{v}-bench.txt"
    if not path.exists():
        args=[str(CLI.with_name("llama-bench.exe")),"-m",str(model(v)),"-ngl","99","-fa","on","-p","512","-n","256","-r","5"]
        p=subprocess.run(args,capture_output=True,timeout=360,check=True)
        text=(p.stderr+p.stdout).decode("utf-8","replace")
        if "tg256" not in text or "CUDA" not in text:
            raise ValueError(text[-900:])
        path.write_text(text,encoding="utf-8")
    print(path.read_text(encoding="utf-8")[-360:],flush=True)

def run(v):
    verify()
    if lab.sha256(model(v))!=manifest(v)["sha256"]:
        raise ValueError("Unexpected weights")
    if v not in ("control","v1","v2"):
        rows=infer(v,read(DEV),devfile(v),lab.sha256(DEV))
        if any(r["truncated"] for r in rows):
            raise ValueError("Inspect incomplete output")
        bench(v)
    from tracker import diagnostics, refresh
    diagnostics(v)
    refresh()

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("version")
    args=parser.parse_args()
    v=args.version
    if v not in ("control","v1","v2"):
        spec=read(HERE/"recipes.json")[v]
        build(v,**spec)
    run(v)

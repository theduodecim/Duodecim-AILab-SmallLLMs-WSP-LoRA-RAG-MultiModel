"""Session 3, isolated manifests and selection. Run from the repository root."""
from runtime import *
import math,struct
from evaluate import measure
from score import summarize,compare,eligible,ranking

def locked():
    lock=read(H/"preregistered.json")
    for name,h in lock["inputs"].items():
        if sha(H/name)!=h: raise ValueError(name)
    for name,h in read(H/"environment.json")["hashes"].items():
        if name.endswith((".exe",".dll")) and sha(lab.DEFAULT_ENGINE/name)!=h: raise ValueError(name)
    old.verify()
    return lock

def build(v,trial):
    if (H/"selection.json").exists():raise ValueError("Study closed")
    parent=trial["parent"]
    src=model(parent)
    pm=old.manifest(parent)
    assert parent=="v10" and pm["sha256"]==read(H.parent/"frozen.json")["sha256"]
    with src.open("rb") as f:
        meta,t=wsp.parse(f)
        f.seek(0)
        data=bytearray(src.stat().st_size)
        f.readinto(data)
    assert hashlib.sha256(data).hexdigest()==pm["sha256"] and len(data)==229312224
    assert sum(math.prod(s) for s,_,_ in t.values())==old.TOTAL
    changes={e["offset"]:e for e in pm["edits"]}
    touched=[]
    with wsp.SOURCE.open("rb") as f:
        for op in trial["recipe"]:
            kind,k,factor=op[:3]
            if kind=="norm":
                shape,dtype,off=t[k]
                assert len(shape)==1 and dtype==0
                f.seek(off)
                fmt=f"<{shape[0]}f"
                x=struct.unpack(fmt,f.read(4*shape[0]))
                struct.pack_into(fmt,data,off,*(a*factor for a in x))
                y=struct.unpack_from(fmt,data,off)
                changes[off]=dict(tensor=k,offset=off,factor=factor,changed=sum(a!=b for a,b in zip(x,y)))
                touched.append(k)
            elif kind=="row":
                index=meta["tokenizer.ggml.tokens"].index(k)
                key="token_embd.weight"
                assert t[key][:2]==((1024,65536),14)
                for i in range(4):
                    off=t[key][2]+(4*index+i)*210
                    f.seek(off)
                    block=f.read(210)
                    x=struct.unpack_from("<e",block,208)[0]
                    struct.pack_into("<e",data,off+208,x*factor)
                    y=struct.unpack_from("<e",data,off+208)[0]
                    assert x!=y and x*y>0
                    changes[off+208]=dict(tensor=key,offset=off+208,row=index,before=x,after=y,changed=wsp.q6_nonzero(block))
                touched.append(key)
            else:
                from mechanisms import apply
                apply(op,f,data,meta,t,changes,touched)
    h=hashlib.sha256(data).hexdigest()
    assert h!=pm["sha256"]
    # Restore only declared spans, then compare every byte through the original hash.
    from verify_evolution import intervals
    out=model(v)
    info=dict(version=v,**trial,model=out.name,sha256=h,parent_sha256=pm["sha256"],bytes=len(data),
            parameters=old.TOTAL,changes_from_parent=sorted(set(touched)),edits=list(changes.values()),
            weights=sum(e["changed"] for e in changes.values()),protocol=sha(H/"preregistered.json"))
    if not out.exists():
        with out.open("xb") as f:f.write(data)
    assert sha(out)==h
    with wsp.SOURCE.open("rb") as f:
        for offset,length in intervals(info,t):
            f.seek(offset)
            data[offset:offset+length]=f.read(length)
    assert hashlib.sha256(data).hexdigest()==wsp.SHA
    path=H/f"manifest-{v}.json"
    if path.exists(): assert read(path)==info
    else:save(path,info)

def history_diff(v,ref):
    a,b=[read(H/f"dev-{name}.json")["historical"]["rows"] for name in [v,ref]]
    assert [x["id"] for x in a]==[x["id"] for x in b]
    return dict(won=[x["id"] for x,y in zip(a,b) if x["correct"] and not y["correct"]],
                lost=[x["id"] for x,y in zip(a,b) if not x["correct"] and y["correct"]])
def report():
    versions=["control","v10"]+[f"v{i}" for i in range(13,23) if (H/f"dev-v{i}.json").exists()]
    result={v:summarize(v) for v in versions}
    for v,e in result.items():
        e["sha256"]=read(H/f"dev-{v}.json")["config"]["model"]
        m=old.manifest(v) if v in versions[:2] else read(H/f"manifest-{v}.json")
        assert e["sha256"]==m["sha256"]
        e.update(weights=m.get("weights",m.get("changed_weights")),parent=m.get("parent"),hypothesis=m.get("hypothesis","Referencia"),
                 tensors=m.get("changes_from_parent",[]),recipe=m.get("recipe",[]))
        e["paired"]={b:dict(**compare(e["graded"],result[b]["graded"]),history=history_diff(v,b)) for b in versions[:2]}
        e["eligible"]=eligible(e,result["v10"]) if v not in versions[:2] else False
    save(H/"metrics.json",result)
    if (H/"render.py").exists():
        from render import publish
        publish(result)
    for v,e in result.items():
        print(v,e["history"],e["strict"],round(e["coverage"]*100,2),e["conflict"],e["tg"],e["sustained"],e["eligible"],flush=True)
    return result
def next_spec(lock):
    result=report()
    ids=sorted([v for v in result if v not in lock["control"]],key=lambda v:ranking(result[v]),reverse=True)
    for i,v in enumerate(ids):
        for w in ids[i+1:]:
            if all(result[k]["coverage"]>result["v10"]["coverage"] and result[k]["history"]>=result["v10"]["history"] for k in [v,w]) and set(result[v]["tensors"]).isdisjoint(result[w]["tensors"]):
                return dict(parent="v10",hypothesis=f"Contrastar aditividad de las mejoras de {v} y {w}, disjuntas.",recipe=result[v]["recipe"]+result[w]["recipe"])
    return None

def run(v):
    if not __debug__: raise RuntimeError("Assertions required")
    lock=locked()
    if v=="report":return report()
    if v=="freeze":
        result=report()
        assert set(lock["trials"]).issubset(result)
        assert "v22" in result or not next_spec(lock)
        ids=[v for v in result if v not in lock["control"]]
        good=[v for v in ids if result[v]["eligible"]]
        best=max(good or ids,key=lambda v:ranking(result[v]))
        record=dict(id=best,sha256=result[best]["sha256"],eligible=bool(good),
            protocol=sha(H/"preregistered.json"),metrics=sha(H/"metrics.json"),n_trials=len(ids))
        path=H/"selection.json"
        if path.exists(): assert record==read(path)
        else:save(path,record)
        print("Frozen",record)
        return
    assert v in lock["trials"] or v=="v22"
    prev=int(v[1:])-1
    if prev>=13:assert (H/f"dev-v{prev}.json").exists()
    spec=lock["trials"].get(v) if v!="v22" else next_spec(lock)
    if not spec:
        print("No disjoint combination qualified")
        return
    if v=="v22":save(H/"combination.json",spec)
    build(v,spec)
    measure(v)
    report()

if __name__=="__main__":run(sys.argv[1])

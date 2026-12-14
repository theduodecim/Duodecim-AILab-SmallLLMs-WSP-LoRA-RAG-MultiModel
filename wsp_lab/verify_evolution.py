"""Verify every cumulative edit against the original without writing to a GGUF."""
import hashlib, math
import csv
from tracker import speed
from experiment import HERE, S, TOTAL, model, manifest, lines, devfile, read, save
import lab, wsp

def intervals(item,tensors):
    for edit in item['edits']:
        key = edit.get("tensor","token_embd.weight")
        shape,typ,start=tensors[key]
        off = edit["offset"]
        if typ==0:
            size=4 if "index" in edit else 4*math.prod(shape)
            assert off>=start and off+size<=start+4*math.prod(shape)
            yield off,size
        elif typ==14 and key=="token_embd.weight":
            assert (off-start)%210==208 and (off-start)//210<65536*4 and off>=start
            yield off,2
        elif typ==12 and key.endswith("ffn_up.weight"):
            assert off==start+576*edit["index"] and 0<=edit["index"]<4608
            for i in range(4):
                yield off+144*i,4
        else:
            raise ValueError(key)

def audit():
    doc=read(HERE/"evolution.json")
    with (HERE/"evolution.csv").open(encoding="utf-8-sig",newline="") as f:
        rows=list(csv.DictReader(f))
    assert len(rows)==len(doc['models'])
    assert lab.sha256(wsp.SOURCE)==wsp.SHA
    assert lab.sha256(wsp.ROOT/"backups"/wsp.SOURCE.name)==wsp.SHA
    evidence=read(HERE/"evolution-outputs.json")
    dev=read(HERE/"dev.json")
    assert evidence["dataset"]==lab.sha256(HERE/"dev.json")
    assert len(evidence["control"])==100
    records={}
    with wsp.SOURCE.open("rb") as src:
        _,t=wsp.parse(src)
        for r,e in zip(rows,doc['models']):
            v=e['id']
            m=manifest(v)
            assert r["version"]==v and int(r["dev_pct"])==e['strict'] and e['tg']>=200
            assert len(lines(devfile(v)))==100
            assert all(e[key]==value for key,value in speed(v).items())
            assert e["pct"]==e["weights"]*100/TOTAL
            data=bytearray(model(v).stat().st_size)
            with model(v).open('rb') as f:
                assert f.readinto(data)==229312224
            assert hashlib.sha256(data).hexdigest()==m["sha256"]==r["sha256"]
            if v!="control":
                assert sum(item['changed'] for item in m['edits'])==e['weights']
                if "parent_sha256" in m:
                    assert m["parent_sha256"]==manifest(e["parent"])["sha256"]
            item=evidence["models"][v]
            assert item["sha256"]==e["sha256"]
            raw={**evidence["control"],**item["replacements"]}
            scores=[lab.score(c,raw[c["id"]]) for c in dev]
            assert [c["id"] for c,pair in zip(dev,scores) if pair[0]]==e["correct"]
            assert sum(pair[1] for pair in scores)==e["relaxed"]
            count=0
            for offset,length in intervals(m,t):
                src.seek(offset)
                old=src.read(length)
                count+=sum(x!=y for x,y in zip(data[offset:offset+length],old))
                data[offset:offset+length]=old
            assert hashlib.sha256(data).hexdigest()==wsp.SHA
            records[v]=dict(sha256=m["sha256"],changed_bytes=count,restored=wsp.SHA,
                            dev_trace=lab.sha256(devfile(v)),probes=lab.sha256(S/f"{v}-probes.jsonl"))
            print(v,count,"bytes differ, SHA-256 restored",flush=True)
            del data
    save(HERE/"evolution-audit.json",records)

if __name__=="__main__":
    if not __debug__:
        raise RuntimeError("Do not disable Python assertions")
    audit()

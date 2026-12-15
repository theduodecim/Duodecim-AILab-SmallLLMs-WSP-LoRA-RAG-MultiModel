"""Read-only audit of local runs and byte-level restoration on session 3 models."""
from runtime import *
from score import summarize, grade
from study import locked
from verify_evolution import intervals
def audit():
    lock=locked()
    result=read(H/"metrics.json")
    if (H/"selection.json").exists(): assert read(H/"selection.json")["metrics"]==sha(H/"metrics.json")
    env=read(H/"environment.json")
    dev=read(old.DEV)
    stats={}
    with wsp.SOURCE.open("rb") as f:
        _,t=wsp.parse(f)
        for v,e in result.items():
            path=model(v)
            data=bytearray(path.stat().st_size)
            with path.open("rb") as stream:stream.readinto(data)
            assert len(data)==229312224 and hashlib.sha256(data).hexdigest()==e["sha256"]
            m=old.manifest(v) if v in ("control","v10") else read(H/f"manifest-{v}.json")
            assert m["sha256"]==e["sha256"]
            assert sum(x["changed"] for x in m["edits"])==e["weights"]
            if v in lock["trials"]:assert lock["trials"][v]["recipe"]==m["recipe"]
            for off,size in intervals(m,t):
                f.seek(off)
                data[off:off+size]=f.read(size)
            assert hashlib.sha256(data).hexdigest()==wsp.SHA
            del data
            run=read(H/f"dev-{v}.json")
            assert run["config"]["engine"]==env["hashes"][SERVER.name]
            assert len(run["historical"]["rows"])==100
            for c,r in zip(dev,run["historical"]["rows"]):
                assert c["id"]==r["id"] and lab.score(c,r["answer"])==(r["correct"],r["relaxed"])
            for speed in run["speed"]:
                assert speed["model_n_params"]==354483968 and len(speed["samples_ts"])==5
            assert summarize(v)["graded"]==e["graded"]
            stats[v]=dict(model_sha=e["sha256"],restored=wsp.SHA,dev_sha=sha(H/f"dev-{v}.json"),bytes=path.stat().st_size)
            print(v,"OK",flush=True)
    save(H/"audit.json",stats)
if __name__=="__main__":
    if not __debug__:raise RuntimeError("Assertions required")
    audit()

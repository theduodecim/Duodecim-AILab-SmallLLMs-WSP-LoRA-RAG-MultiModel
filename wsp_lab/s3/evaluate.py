"""Sequential evaluation. Keep the historical server configuration separate."""
from runtime import *
def historical(v):
    label="s3-"+v
    files=sorted(old.OUT.glob(label+"-dev-*/results.json"))
    if not files:
        subprocess.run([sys.executable,str(H.parent/"lab.py"),"run","--label",label,
                        "--model",str(model(v)),"--split","dev"],check=True,stdout=subprocess.DEVNULL)
        files=sorted(old.OUT.glob(label+"-dev-*/results.json"))
    x=read(files[-1])
    m=x["meta"]
    if (m["model_sha256"]!=sha(model(v)) or m["dataset_sha256"]!=sha(old.DEV) or
        m["engine_sha256"]!=sha(SERVER) or m["status"]!="complete" or len(x["cases"])!=100):
        raise ValueError("Mismatched historical run")
    return dict(run=files[-1].parent.name,summary=x["summary"],rows=[{k:r[k] for k in ("id","answer","correct","relaxed","generated_tokens","generation_tps","generation_ms","wall_ms")} for r in x["cases"]])
def bench(v):
    text=subprocess.run([str(BENCH),"-m",str(model(v)),"-ngl","99","-fa","on","-p","512","-n","256","-r","5","-o","json"],
                        check=True,capture_output=True).stdout.decode('utf8')
    rows=json.loads(text)
    save(B/f"bench-{v}.json",rows)
    return [{k:r.get(k) for k in ("build_commit","build_number","model_n_params","model_size","n_prompt","n_gen","avg_ts","stddev_ts","samples_ts","gpu_info")} for r in rows]
def measure(v,suite="dev"):
    tests=read(H/f"{suite}.json")
    out=H/f"{suite}-{v}.json"
    sig=dict(model=sha(model(v)),suite=digest(tests),engine=sha(SERVER),ctx=4096,budget=1024,seed=42,temp=0)
    if out.exists():
        assert read(out)["config"]==sig
        return read(out)
    data=dict(version=v,config=sig,rows=[])
    if suite=="dev":
        data["historical"]=historical(v)
        data["speed"]=bench(v)
        print(v,"historical",data["historical"]["summary"]["correct"],"tg",round(data["speed"][1]["avg_ts"],2),flush=True)
    with serve(v,4096,suite) as (base,mem):
        for c in tests:
            pred=call(base,v,c["prompt"],1024)
            if pred["prompt"]+1024>4096: raise ValueError("Context overflow")
            data["rows"].append(dict(id=c["id"],**pred))
            save(B/f"partial-{suite}-{v}.json",data)
    data["vram_mib"]=mem
    save(out,data)
    print(suite,v,len(data["rows"]),flush=True)
    return data
if __name__=="__main__":
    for v in sys.argv[1:]:measure(v)

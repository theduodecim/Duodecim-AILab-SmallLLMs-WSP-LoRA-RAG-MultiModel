"""Sequential local inference, no agent or tools. All data in this study are synthetic."""
import ast, hashlib, json, os, re, socket, statistics, subprocess, sys, time
from contextlib import contextmanager
from pathlib import Path
H=Path(__file__).resolve().parent
sys.path.insert(0,str(H.parent))
from offline_dev import BASE, CLI
import lab, wsp, experiment as old
R=lab.ROOT
B=R/"benchmarks/session3"
B.mkdir(exist_ok=True,parents=True)
SERVER=lab.DEFAULT_ENGINE/"llama-server.exe"
BENCH=SERVER.with_name("llama-bench.exe")
read,save,sha,model=old.read,old.save,lab.sha256,old.model
def digest(x):
    return hashlib.sha256(json.dumps(x,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
def vram():
    return int(subprocess.check_output(["nvidia-smi","--query-gpu=memory.used","--format=csv,noheader,nounits"]).splitlines()[0])
def engine_check():
    d=read(H.parent/"frozen.json")
    old.verify()
    checks={SERVER:read(BASE)["meta"]["engine_sha256"],model("control"):d["control"],
            model("v10"):d["sha256"],H.parent/"recipes.json":d["recipes_sha256"],
            H.parent/"evolution.csv":d["development_csv_sha256"],old.DEV:d["dataset"]}
    for path,h in checks.items():
        if sha(path)!=h: raise ValueError(path)
    with wsp.SOURCE.open("rb") as f: m,t=wsp.parse(f)
    toks=m['tokenizer.ggml.tokens']
    save(H/"environment.json",dict(main="424da0e07e3624eda867019b220003f26474b79b",local="29afada",previous="b36751c",
         hashes={p.name:sha(p) for p in [*checks,CLI,BENCH,lab.DEFAULT_ENGINE/"llama.dll",lab.DEFAULT_ENGINE/"ggml-cuda.dll",H.parent/"lab.py"]},
         template=m['tokenizer.chat_template'],special=toks[:10],eos=m['tokenizer.ggml.eos_token_id'],bos=m['tokenizer.ggml.bos_token_id'],
         gpu=subprocess.check_output(["nvidia-smi","--query-gpu=name,driver_version,memory.total","--format=csv,noheader"],text=True).strip(),
         python=sys.version))
@contextmanager
def serve(v,ctx,stage):
    with socket.socket() as s:
        s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    args=[str(SERVER),'-m',str(model(v)),'-ngl','99','-fa','on','-c',str(ctx),'-np','1','--host','127.0.0.1','--port',str(port)]
    with (B/f'{stage}-{v}-{ctx}.log').open("ab") as f:
        mem=dict(idle=vram())
        p=subprocess.Popen(args,stdout=f,stderr=f,cwd=lab.DEFAULT_ENGINE)
        try:
            for i in range(360):
                if p.poll()!=None: raise RuntimeError("server exit")
                try:
                    if lab.request(base+"/health",timeout=1).get("status")=="ok":break
                except OSError:pass
                time.sleep(.5)
            else: raise RuntimeError("server timeout")
            lab.request(base+'/v1/chat/completions',dict(model=model(v).name,messages=[dict(role='user',content='Responde solamente OK.')],temperature=0,seed=42,max_tokens=8,stream=False,cache_prompt=False))
            mem["loaded"]=vram()
            yield base,mem
            mem["end"]=vram()
        finally:
            if p.poll()==None:
                p.terminate()
                p.wait(timeout=20)

def call(base,v,prompt,limit,system=None,schema=None,temp=0,probe=False):
    messages=([dict(role="system",content=system)] if system else [])+[dict(role="user",content=prompt)]
    payload=dict(model=model(v).name,messages=messages,temperature=temp,seed=42,max_tokens=limit,stream=False,cache_prompt=False)
    if schema: payload["response_format"]=dict(type="json_schema",schema=schema)
    if probe: payload["return_tokens"]=True
    t=time.perf_counter()
    resp=lab.request(base+"/v1/chat/completions",payload)
    ms=round((time.perf_counter()-t)*1000,3)
    c=resp["choices"][0]
    u=resp["usage"]
    tm=resp["timings"]
    return dict(raw=c["message"]["content"] or "",finish=c["finish_reason"],prompt=u["prompt_tokens"],
                generated=u["completion_tokens"],timing=tm,wall_ms=ms,request_hash=digest(payload),
                **({"response":resp} if probe else {}))

if __name__=="__main__":
    engine_check()
    with serve("v10",2048,"probe") as (base,mem):
        print(call(base,"v10","Escribe solamente OK.",40,probe=True))
        print(lab.request(base+"/apply-template",{"messages":[{"role":"user","content":"Escribe solamente OK."}]}))
        print(mem)


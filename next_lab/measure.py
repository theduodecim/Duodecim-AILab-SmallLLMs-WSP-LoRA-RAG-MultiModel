"""Matched serial GGUF runs. No benchmark examples enter the trainers."""
import sys, json, statistics as st, os, time, urllib.request, urllib.error, subprocess, psutil
from pathlib import Path
from suites import cases,grade
H=Path(__file__).resolve().parent
R=H.parent
B=R/'benchmarks/next'
D=H/'results'
for folder in (B,D):folder.mkdir(exist_ok=True,parents=True)
sys.path.insert(0,str(R/'lora_lab'))
import evaluate_local as ev
rt=ev.rt
sha,read,save=rt.sha,rt.read,rt.save
ev.OUT=rt.B=B
def register(v):
    if v not in ev.MODELS:
        if not v.isalnum():raise ValueError(v)
        ev.MODELS[v]=R/f'models/DuodecimModel-Next-{v}.gguf'
    return rt.model(v)
def stat(x):
    return dict(n=len(x),mean=st.mean(x),median=st.median(x),low=min(x),high=max(x),sd=st.stdev(x) if len(x)>1 else None)
def probe(base,v):
    readings=[]
    for count in (6,140,460):
        for i in range(3):
            p=f'Ficha {i}. '+'El lote verde queda registrado. '*count+'Enumera las primeras cien palabras del texto con sus posiciones.'
            body=dict(model=rt.model(v).name,messages=[dict(role='user',content=p)],temperature=0,seed=42,max_tokens=128,cache_prompt=False,stream=True)
            start=time.perf_counter()
            first=None
            tm=None
            with urllib.request.urlopen(urllib.request.Request(base+'/v1/chat/completions',json.dumps(body).encode(),{'Content-Type':'application/json'}),timeout=60) as res:
                for line in res:
                    if not line.startswith(b'data: ') or b'[DONE]' in line:continue
                    d=json.loads(line[6:])
                    if first is None and d.get('choices') and d['choices'][0].get('delta',{}).get('content'):
                        first=time.perf_counter()
                    if d.get('timings'):tm=d['timings']
            elapsed=time.perf_counter()-start
            assert first and tm
            readings.append(dict(repeats=count,prompt=tm['prompt_n'],out=tm['predicted_n'],prefill=tm['prompt_per_second'],decode=tm['predicted_per_second'],ttft_ms=(first-start)*1000,wall_ms=elapsed*1000))
    return readings
def evaluate(v,final=False):
    path=register(v)
    version=sha(path)
    if v in ('v10','control','native','v1'):
        ev.OUT=R/'benchmarks/session4'
        try: ev.check(v)
        finally: ev.OUT=B
    else:assert version==read(D/(v+'-weights.json'))['sha256']
    if final:
        assert read(H/'locked.json')['models'][v]==version
    split='final' if final else 'dev'
    dest=D/f'{v}-{split}.json'
    if dest.exists():
        assert read(dest)['sha256']==version
        return
    result=dict(model=path.name,sha256=version,bytes=path.stat().st_size,engine=sha(rt.SERVER),bench=sha(rt.BENCH),split=split,temp=0,seed=42,cache=False)
    if not final:
        result['bench']=ev.benchmark(v)
        result['tg']=stat(result['bench'][1]['samples_ts'])
        result['pp']=stat(result['bench'][0]['samples_ts'])
        print(v,'tg',result['tg']['mean'],flush=True)
        history=[]
        with rt.serve(v,2048,'historical') as (base,_):
            for c in read(R/'wsp_lab/dev.json'):
                pred=rt.call(base,v,c['prompt'],256)
                ok,relaxed=rt.lab.score(c,pred['raw'])
                history.append(dict(id=c['id'],category=c['category'],correct=ok,relaxed=relaxed,**pred))
        result['history']=history
        print('history',sum(x['correct'] for x in history),flush=True)
        save(B/f'partial-{v}.json',result)
        result['s3']=ev.extra(v,read(ev.S3/'dev.json'),'s3')
        print('S3',result['s3']['summary']['strict'],flush=True)
    with rt.serve(v,4096,split) as (base,mem):
        if v=='control' and not final:
            try:
                ans=rt.lab.request(base+'/v1/completions',dict(model=path.name,prompt='Norte y sur',echo=True,logprobs=10,max_tokens=1))
                result['echo']=ans['choices'][0]
            except urllib.error.HTTPError as ex:result['echo']=[ex.code,ex.read().decode()[:450]]
        rows=[]
        for c in cases(split):
            pred=rt.call(base,v,c['prompt'],256)
            g=grade(c,pred['raw'])
            g['strict']=bool(g['strict'] and pred['finish']=='stop')
            rows.append(dict(id=c['id'],category=c['category'],g=g,**pred))
        result['new']=rows
        if not final:
            result['profile']=probe(base,v)
            result['ram_available_mib']=psutil.virtual_memory().available//2**20
            result['gpu_snapshot']=subprocess.check_output(['nvidia-smi','--query-gpu=memory.used,utilization.gpu,power.draw','--format=csv'],text=True)
    result['mem']=mem
    print(v,split,sum(x['g']['strict'] for x in rows),flush=True)
    save(dest,result)
if __name__=='__main__':
    assert __debug__
    for v in sys.argv[1:]:
        if v!='--final':evaluate(v,'--final' in sys.argv)


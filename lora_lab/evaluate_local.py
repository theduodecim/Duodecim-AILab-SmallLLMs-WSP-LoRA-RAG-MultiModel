"""Serial GGUF evaluation. Reuse unmodified lab.py and the frozen S3 rubric."""
from pathlib import Path
import sys, subprocess, json, statistics, hashlib, datetime
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
S3 = ROOT/'wsp_lab/s3'
OUT = ROOT/'benchmarks/session4'
OUT.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(S3))
import runtime as rt
import score
from runtime import lab, read, sha, save

MODELS = {v: rt.model(v) for v in ['control','v10']}
MODELS.update({v: ROOT/f'models/Duodecim-LFM-350M-LoRA-{v}.gguf' for v in ['native','v1','v2']})
# Route only paths. All requests, Jinja, settings and scores are the same as in S3.
rt.model = MODELS.__getitem__
rt.B = OUT
RESULTS = HERE/'results'
RESULTS.mkdir(exist_ok=True)

def check(v):
    env = read(S3/'environment.json')['hashes']
    path = MODELS[v]
    for p in [rt.SERVER,rt.BENCH, S3.parent/'lab.py',S3.parent/'dev.json']:
        assert sha(p) == env[p.name],p
    for p in ('score.py','runtime.py','dev.json'):
        assert sha(S3/p) == read(S3/'preregistered.json')['inputs'][p],p
    digest = sha(path)
    if v in ('control','v10'):
        assert digest == env[path.name]
    else:
        assert digest == read(OUT/v/'export.json')['sha256']
    return dict(model=path.name,sha256=digest,bytes=path.stat().st_size,
                server=sha(rt.SERVER),bench=sha(rt.BENCH),suite=sha(S3/'dev.json'),
                historical=sha(S3.parent/'dev.json'),rubric=sha(S3/'score.py'))

def historical(v, cfg):
    label='s4-'+v
    files=sorted(OUT.parent.glob(label+'-dev-*/results.json'))
    if not files or read(files[-1])['meta']['status']!='complete':
        subprocess.run([sys.executable,str(S3.parent/'lab.py'),'run','--label',label,'--model',
                        str(MODELS[v]),'--split','dev'],stdout=subprocess.DEVNULL,check=True)
        files=sorted(OUT.parent.glob(label+'-dev-*/results.json'))
    d=read(files[-1])
    m=d['meta']
    assert (m['model_sha256'],m['dataset_sha256'],m['engine_sha256'],m['status']) == (
            cfg['sha256'],cfg['historical'],cfg['server'],'complete')
    assert len(d['cases'])==100 and not any(r['error'] for r in d['cases'])
    rows=[{k:r[k] for k in ('id','answer','correct','relaxed','generation_tps','generated_tokens','wall_ms')} for r in d['cases']]
    return dict(run=files[-1].parent.name,summary=d['summary'],rows=rows)

def benchmark(v):
    args=[str(rt.BENCH),'-m',str(MODELS[v]),'-ngl','99','-fa','on','-p','512','-n','256','-r','5','-o','json']
    d=json.loads(subprocess.run(args,capture_output=True,check=True).stdout)
    assert len(d)==2 and d[1]['n_gen']==256 and d[0]['n_prompt']==512
    for r in d:
        assert len(r['samples_ts'])==5 and r['model_n_params']==354483968 and str(r['build_number'])=='12977'
    save(OUT/f'bench-{v}.json',d)
    return [{k:r[k] for k in ('avg_ts','stddev_ts','n_gen','n_prompt','samples_ts','model_n_params','build_number','build_commit','gpu_info')} for r in d]

def extra(v,cases,tag):
    rows=[]
    with rt.serve(v,4096,'s4-'+tag) as (base,mem):
        for c in cases:
            pred=rt.call(base,v,c['prompt'],1024)
            assert pred['prompt']+1024<=4096
            rows.append(dict(id=c['id'],**pred))
            save(OUT/f'partial-{tag}-{v}.json',rows)
    graded=[score.grade(c,r) for c,r in zip(cases,rows)]
    long_ok={r['id']:r['timing']['predicted_per_second'] for r,g in zip(rows,graded)
             if g['strict'] and r['generated']>=256}
    summary=dict(**score.summary(graded),groups={k:score.summary([x for x in graded if x['group']==k])
                 for k in dict.fromkeys(x['group'] for x in graded)},sustained=long_ok,
                 capped=[r['id'] for r in rows if r['finish']=='length'],
                 prefill_tps=statistics.mean(r['timing']['prompt_per_second'] for r in rows),
                 median_wall_ms=statistics.median(r['wall_ms'] for r in rows))
    return dict(rows=rows,graded=graded,summary=summary,vram_mib=mem,ctx=4096,budget=1024,seed=42,temp=0)

def run(v):
    config=check(v)
    path=RESULTS/f'{v}.json'
    if path.exists():
        assert read(path)['config']==config
        return read(path)
    h=historical(v,config)
    print(v,'history',h['summary']['correct'],flush=True)
    speed=benchmark(v)
    print(v,'tg256',speed[1]['avg_ts'],flush=True)
    additional=extra(v,read(S3/'dev.json'),'coverage')
    print(v,'coverage',additional['summary']['coverage'],flush=True)
    d=dict(config=config,historical=h,speed=speed,coverage=additional)
    save(path,d)
    return d

if __name__=='__main__':
    if not __debug__: raise RuntimeError('Assertions required')
    for v in sys.argv[1:]:run(v)

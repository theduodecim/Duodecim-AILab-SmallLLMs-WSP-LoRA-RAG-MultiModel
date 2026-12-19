"""Serial controller. Reuses only checkpoints whose hashes match. No network, no installs."""
import sys,os,time,subprocess,json
from measure import R,H,D,B,register,sha,read,save,rt
def metrics(v):
    x=read(D/f'{v}-dev.json')
    h=x['history']
    s=x['s3']['summary']
    n=x['new']
    cats={k:sum(r['correct'] for r in h if r['category']==k) for k in sorted({r['category'] for r in h})}
    a,b,c=sum(cats.values()),s['strict'],sum(r['g']['strict'] for r in n)
    return dict(total=a+b+c,historical=a,s3=b,ng=c,**cats,coverage=s['coverage'],conflict=s['conflict'],tg=x['tg']['mean'])
def rank(v):
    m=metrics(v)
    return m['total'],m['logic'],m['coverage']
def gate(v):
    a,b=metrics(v),metrics('v10')
    return (all(a[k]>=b[k] for k in ('logic','math','instruction','text','coverage','s3'))
        and a['historical']>b['historical'] and a['ng']>b['ng'] and a['conflict']<=b['conflict'] and a['tg']>=200)
def call(script,*args,timeout=900):
    cmd=[sys.executable,'-u',str(H/script),*args]
    with (B/'events.jsonl').open('a',encoding='utf8') as log:
        def note(state):
            log.write(json.dumps(dict(time=time.time(),script=script,args=args,state=state))+'\n')
            log.flush()
        note('start')
        print(script,*args,flush=True)
        res=subprocess.run(cmd,cwd=R,timeout=timeout)
        note(res.returncode)
        res.check_returncode()
def evaluate(v):
    if not (D/f'{v}-dev.json').exists():call('measure.py',v)
    assert sha(register(v))==read(D/f'{v}-dev.json')['sha256']
    print(v,metrics(v),flush=True)
    if (H/'report.py').exists():call('report.py')
def wsp(parent,name):
    if not (D/f'{name}-weights.json').exists():call('space.py',parent,name,'1')
    meta=read(D/f'{name}-weights.json')
    assert meta['parent']==parent and meta['parent_sha']==sha(register(parent))
    evaluate(name)
def run():
    if rt.vram()>=3000:raise RuntimeError('GPU busy. Stop until teacher has been released.')
    for v in ['control','v10','native','v1']:evaluate(v)
    wsp('native','WSP')
    if not (H/'data/validated.jsonl').exists():raise RuntimeError('Teacher data not ready')
    models=['WSP']
    trained=[]
    for v in ('Mixed','Curriculum'):
        if not (D/f'{v}-weights.json').exists():
            if (D/f'{v}-train.json').exists() and not read(D/f'{v}-train.json')['best']:continue
            try:call('train.py',v,timeout=1100)
            except subprocess.CalledProcessError:
                if not (D/f'{v}-train.json').exists() or read(D/f'{v}-train.json')['best']:raise
                continue
        evaluate(v)
        trained.append(v);models.append(v)
    if trained:
        best=max(trained,key=rank)
        wsp(best,'Hybrid')
        models.append('Hybrid')
        if metrics('Hybrid')['logic']<metrics('v10')['logic']:
            if not (D/'Half-weights.json').exists():call('train.py','Half',best)
            evaluate('Half')
            wsp('Half','Blend')
            models.extend(['Half','Blend'])
    else:raise RuntimeError('Neither adapter improved validation')
    eligible=[v for v in models if gate(v)]
    candidate=max(eligible or models,key=rank)
    lock=dict(models={v:sha(register(v)) for v in ['control','v10','native','v1',*models]},
              selected=candidate,eligible=eligible,reference='v10',parent=best,
              suite=read(H/'suites/freeze.json'),design=sha(H/'design.md'),dev={v:metrics(v) for v in models})
    if (H/'locked.json').exists():assert read(H/'locked.json')==lock
    else:save(H/'locked.json',lock)
    print('LOCKED',candidate,eligible,flush=True)
    for v in lock['models']:
        call('measure.py','--final',v)
        if (H/'report.py').exists():call('report.py')
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    os.environ['HF_HUB_OFFLINE']='1'
    os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
    os.environ['PYTHONDONTWRITEBYTECODE']='1'
    os.environ['TMP']=os.environ['TEMP']=str(B)
    run()


"""Post-lock replication, speed ablations, and the assisted document example."""
import subprocess,sys,json,os,tempfile
from measure import D,H,B,R,rt,register,read,sha,save,stat,grade,cases,ev,probe
from run import call
def repeat(v):
    path=D/f'{v}-repeat.json'
    if path.exists():return
    x=read(D/f'{v}-dev.json')
    assert x['sha256']==sha(register(v))
    with rt.serve(v,2048,'rerun') as (base,mem):
        preds=[]
        for c in read(R/'wsp_lab/dev.json'):
            row=rt.call(base,v,c['prompt'],256)
            preds.append(dict(id=c['id'],correct=rt.lab.score(c,row['raw'])[0],**row))
    more=ev.extra(v,read(ev.S3/'dev.json'),'replicate')
    with rt.serve(v,4096,'rerun') as (base,mem):
        rows=[]
        for c in cases('dev'):
            row=rt.call(base,v,c['prompt'],256)
            rows.append(dict(id=c['id'],strict=bool(grade(c,row['raw'])['strict'] and row['finish']=='stop'),**row))
        timings=probe(base,v)
    ref=x['history']+x['s3']['rows']+x['new']
    run=preds+more['rows']+rows
    assert [r['id'] for r in ref]==[r['id'] for r in run]
    diff=[a['id'] for a,b in zip(ref,run) if a['raw']!=b['raw']]
    scores=[sum(x['correct'] for x in preds),more['summary']['strict'],sum(x['strict'] for x in rows)]
    save(path,dict(sha256=sha(register(v)),scores=scores,diff=diff,profile=timings,history=preds,s3=more,ng=rows))
    print('replication',v,scores,'changed',len(diff),flush=True)
def speed(v):
    path=D/f'{v}-tuning.json'
    if path.exists():return
    stats=[]
    for label,fa,extra in [('default','on',[]),('flash_off','off',[]),('kv_q8','on',['-ctk','q8_0','-ctv','q8_0']),('small_batch','on',['-b','256','-ub','128','-t','2'])]:
        args=['-ngl','99','-fa',fa,'-p','512','-n','256','-r','5','-o','json',*extra]
        p=subprocess.run([str(rt.BENCH),'-m',str(register(v)),*args],capture_output=True,timeout=120)
        record=dict(label=label,args=args,exit=p.returncode)
        if p.returncode:record['error']=p.stderr.decode(errors='replace')[-300:]
        else:
            a,b=json.loads(p.stdout)
            assert a['n_prompt']==512 and b['n_gen']==256 and len(b['samples_ts'])==5
            record.update(prefill=stat(a['samples_ts']),decode=stat(b['samples_ts']),runs=[a,b])
        stats.append(record)
        print(label,record.get('decode',{}).get('mean'),flush=True)
    save(path,dict(sha256=sha(register(v)),stats=stats))
def demo(v,py):
    p=H/'documents'
    target=p/('demo_'+v)
    if target.exists():return
    with rt.serve(v,4096,'document') as (base,mem):
        subprocess.run([py,str(p/'pipeline.py'),str(p/'clase.txt'),'--out',str(target),'--port',base.split(':')[-1],'--fallback'],check=True,timeout=180)
    save(D/f'{v}-demo.json',dict(model=sha(register(v)),files={x.name:sha(x) for x in target.iterdir()},method=read(target/'notas.json')['traza']['metodo']))
if __name__=='__main__':
    lock=read(H/'locked.json')
    v=lock['selected']
    assert all((D/f'{m}-final.json').exists() and sha(register(m))==s for m,s in lock['models'].items())
    demo(v,sys.argv[1])
    call('professional.py')
    call('report.py')
    speed(v)
    repeat(v)
    call('precision.py')


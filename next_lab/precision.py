"""Post-lock F16 diagnostic with matched prompts and greedy decoding. Not for selection."""
from measure import H,D,B,R,rt,ev,register,sha,read,save,cases,grade
def run(v):
    path=D/f'{v}-precision.json'
    if path.exists():return
    f=(R/'benchmarks/session4/native' if v=='native' else B/v)/'f16.gguf'
    digest=read(R/'benchmarks/session4/native/export.json')['f16_sha'] if v=='native' else read(D/f'{v}-weights.json')['f16']
    assert sha(f)==digest
    tag=v+'Float'
    ev.MODELS[tag]=f
    data=read(D/f'{v}-dev.json')
    assert read(H/'locked.json')['models'][v]==data['sha256']
    preds=[]
    with rt.serve(tag,4096,'precision') as (base,mem):
        for c,y in zip(cases('dev'),data['new'],strict=True):
            assert y['id']==c['id']
            row=rt.call(base,tag,c['prompt'],256)
            g=grade(c,row['raw'])
            g['strict']=bool(g['strict'] and row['finish']=='stop')
            preds.append(dict(id=c['id'],category=c['category'],same=row['raw']==y['raw'],g=g,q4=y['g']['strict'],**row))
    stats=dict(n=len(preds),same=sum(r['same'] for r in preds),f16=sum(r['g']['strict'] for r in preds),q4=sum(r['q4'] for r in preds),
        f16_semantic=sum(r['g']['semantic'] for r in preds),q4_semantic=sum(r['g']['semantic'] for r in data['new']),
        lost_in_q4=[r['id'] for r in preds if r['g']['strict'] and not r['q4']],gained_in_q4=[r['id'] for r in preds if not r['g']['strict'] and r['q4']])
    print(v,stats,flush=True)
    save(path,dict(stats=stats,f16=digest,q4=data['sha256'],rows=preds,mem=mem))
if __name__=='__main__':
    for v in ('native','Mixed','Curriculum'):run(v)


"""Fixed transfer diagnostic on the eight families absent from training. Not the final suite."""
from evaluate_local import RESULTS, check, sha, read, save, rt
from corpus import DATA
import sys, json, unicodedata, statistics

def assess(v):
    f=DATA/'valid.jsonl'
    assert sha(f)==read(DATA/'manifest.json')['splits']['valid']['sha256']
    out=RESULTS/f'internal-{v}.json'
    cfg=dict(**check(v),internal=sha(f))
    if out.exists():
        assert read(out)['config']==cfg
        return
    def normalized(x):return unicodedata.normalize('NFC',x.strip())
    rows=[]
    with rt.serve(v,4096,'family') as (base,mem):
        for line in f.read_text(encoding='utf8').splitlines():
            item=json.loads(line)
            user,target=item['messages']
            pred=rt.call(base,v,user['content'],1024)
            assert pred['prompt']+1024<=4096
            correct=normalized(pred['raw'])==normalized(target['content'])
            if item['family']=='llaves':
                try:correct=rt.lab.equal(json.loads(target['content']),rt.lab.strict_json(pred['raw']))
                except ValueError:correct=False
            rows.append(dict(id=item['id'],family=item['family'],correct=correct and pred['finish']=='stop',**pred))
    assert len(rows)==48
    groups={k:sum(r['correct'] for r in rows if r['family']==k) for k in sorted({r['family'] for r in rows})}
    report=dict(config=cfg,ctx=4096,budget=1024,seed=42,temp=0,rows=rows,groups=groups,
                correct=sum(groups.values()),vram=mem,median_wall_ms=statistics.median(r['wall_ms'] for r in rows))
    save(out,report)
    print(v,groups,sum(groups.values()),flush=True)
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    for v in sys.argv[1:]:assess(v)

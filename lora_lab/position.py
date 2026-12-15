"""Exploratory only. Move a single shared instruction without changing any grading or content."""
from probes import *
import score
SUFFIX="Respondé únicamente con la palabra o el número pedido."
def paired(v):
    cases=[dict(c,prompt=SUFFIX+' '+c['prompt'][:-len(SUFFIX)-1]) for c in suite()
           if c['prompt'].endswith(' '+SUFFIX)]
    assert len(cases)==24
    target=RESULTS/f'position-{v}.json'
    if target.exists():return
    config=check(v)
    orig=read(RESULTS/f'probes-{v}.json')
    assert orig['config']['sha256']==config['sha256']
    data=extra(v,cases,'position')
    old=[g for g in orig['graded'] if g['id'] in {c['id'] for c in cases}]
    assert [c['id'] for c in cases]==[g['id'] for g in old]
    comparison=score.compare(data['graded'],old)
    save(target,dict(config=config,comparison=comparison,**data))
    print(v,data['summary']['strict'],data['summary']['coverage'],comparison,flush=True)
if __name__=='__main__':
    for v in sys.argv[1:]:paired(v)

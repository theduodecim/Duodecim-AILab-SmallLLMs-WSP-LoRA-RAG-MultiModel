"""Verify all published GGUF hashes and local unmodified scores. No new inference."""
from native import WORK, ROOT, dump, read, sha
from evaluate_local import check, score, MODELS, S3, RESULTS, rt
from corpus import DATA,generate
from export_local import geometry
from probes import suite
import json
def check_rows(v):
    r=read(RESULTS/f'{v}.json')
    assert r['config']==check(v)
    hist=r['historical']['rows']
    assert len(hist)==100
    for c,x in zip(read(S3.parent/'dev.json'),hist):
        assert c['id']==x['id'] and rt.lab.score(c,x['answer'])==(x['correct'],x['relaxed'])
    assert sum(x['correct'] for x in hist)==r['historical']['summary']['correct']
    assert all(x['model_n_params']==354483968 and len(x['samples_ts'])==5 for x in r['speed'])
    for tests,run in [(read(S3/'dev.json'),r['coverage']),(suite(),read(RESULTS/f'probes-{v}.json'))]:
        assert [c['id'] for c in tests]==[q['id'] for q in run['rows']]
        graded=[score.grade(c,x) for c,x in zip(tests,run['rows'])]
        assert graded==run['graded']
        assert all(run['summary'][k]==n for k,n in score.summary(graded).items())
    pre=read(S3/f'dev-{v}.json')
    assert r['config']['sha256']==pre['config']['model']
    assert len(read(RESULTS/f'position-{v}.json')['rows'])==24
    internal=read(RESULTS/f'internal-{v}.json')
    assert internal['config']['internal']==sha(DATA/'valid.jsonl')
    assert [row['id'] for row in internal['rows']]==[x['id'] for x in generate()['valid']]
    return dict(same_historical_scores=sum(x['correct']==y['correct'] for x,y in zip(hist,pre['historical']['rows'])),
                same_historical_text=sum(x['answer']==y['answer'] for x,y in zip(hist,pre['historical']['rows'])),
                same_s3_scores=sum(x==y for x,y in zip(r['coverage']['graded'],read(S3/'metrics.json')[v]['graded'])),
                same_s3_text=sum(x['raw']==y['raw'] for x,y in zip(r['coverage']['rows'],pre['rows'])))

def verify():
    hashes={}
    for i in range(22):
        if i==0: name=MODELS['control'].name;h=read(S3.parent/'frozen.json')['control']
        else:
            m=read(S3.parent/f'wsp-v{i}.json' if i<=12 else S3/f'manifest-v{i}.json')
            name=m['model'];h=m['sha256']
        path=ROOT/'models'/name
        assert path.stat().st_size==229312224 and sha(path)==h,name
        hashes[name]=h
        print('verified',i,flush=True)
    assert geometry(MODELS['control'])==geometry(MODELS['v10'])
    for k,v in generate().items():
        p=DATA/f'{k}.jsonl'
        assert [json.loads(x) for x in p.read_text(encoding='utf8').splitlines()]==v
        assert sha(p)==read(DATA/'manifest.json')['splits'][k]['sha256']
    assert read(RESULTS/'tokenizer.json')['manifest']==read(RESULTS/'screen.json')['frozen_manifest']==sha(DATA/'manifest.json')
    bundles={p.name:sha(p) for p in WORK.parent.glob('wsp-*.bundle') if 'session4' not in p.name}
    assert bundles['wsp-session3.bundle']=='d0bacaa83ea0ac14388fac514d77d8cd41398ffb2fd66b16c3312ca93d7d4051'
    repeat={v:check_rows(v) for v in ('control','v10')}
    d=dict(hashes=hashes,bundles=bundles,replication=repeat)
    print(repeat)
    dump(RESULTS/'integrity.json',d)
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    verify()

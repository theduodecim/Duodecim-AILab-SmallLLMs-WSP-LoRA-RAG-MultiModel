"""Verify the completed local study without starting an inference backend."""
from measure import D,H,B,read,sha,register,rt
from run import gate,rank
from pilot import validate
import json,sys,math,hashlib
from suites import cases,grade
from professional import corpus
def check():
    assert __debug__
    validate()
    lock=read(H/'locked.json')
    assert sha(H/'design.md')==lock['design'] and read(H/'suites/freeze.json')==lock['suite']
    assert lock['selected']==max(lock['eligible'] or lock['dev'],key=rank)
    assert set(lock['eligible'])=={k for k in lock['dev'] if gate(k)}
    manifest={}
    for v,digest in lock['models'].items():
        p=register(v)
        manifest[p.name]=sha(p)
        assert manifest[p.name]==digest
        x=read(D/f'{v}-dev.json')
        assert digest==x['sha256'] and p.stat().st_size==x['bytes']
        assert len(x['history'])==100 and len(x['s3']['rows'])==36 and len(x['profile'])==9
        assert x['engine']==sha(rt.SERVER)
        assert x['tg']['n']==5 and x['pp']['n']==5 and x['bench'][0]['model_n_params']==354483968
        for r,c in zip(x['history'],read(H.parent/'wsp_lab/dev.json'),strict=True):
            assert c['id']==r['id'] and rt.lab.score(c,r['raw'])[0]==r['correct']
        for split,key in [('dev','new'),('final','new'),('professional','rows')]:
            y=read(D/f'{v}-{split}.json')
            assert y['sha256']==digest
            bank=corpus() if split=='professional' else cases(split)
            for r,c in zip(y[key],bank,strict=True):
                g=grade(c,r['raw'])
                g['strict']=bool(g['strict'] and r['finish']=='stop')
                assert c['id']==r['id'] and g==r['g']
        if v in ['Mixed','Curriculum']:
            meta=read(D/f'{v}-train.json')
            assert len(meta['steps'])==23 and len(set(meta['order']))==90
            assert meta['trainable']==172032 and set(meta['order']).isdisjoint(meta['val_ids'])
            for s in meta['steps']:
                if 'adapter' in s:
                    f=B/v/f"step-{s['step']}"/'adapter_model.safetensors'
                    assert sha(f)==s['adapter']
                    manifest[str(f.relative_to(B))]=s['adapter']
    for p in D.glob('*-weights.json'):
        item=read(p)
        if 'edits' in item:
            assert item['changed']==sum(e['weights'] for e in item['edits'])
            assert item['parent_sha']==lock['models'][item['parent']]
    v=lock['selected']
    for name,digest in read(D/f'{v}-demo.json')['files'].items():
        assert sha(H/'documents'/('demo_'+v)/name)==digest
    assert read(D/f'{v}-repeat.json')['sha256']==lock['models'][v]
    print('Verified',len(lock['models']),'GGUFs and',len(manifest)-len(lock['models']),'adapters')
    return manifest
if __name__=='__main__':
    manifest=check()
    if '--write' in sys.argv:
        body=json.dumps(manifest,sort_keys=True,indent=2)+'\n'
        (H/'hashes.json').write_bytes(body.encode())
    else:assert manifest==read(H/'hashes.json')


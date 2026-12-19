"""SICK-R, full MTEB split, mean pooling. Local float32 vector cache in first-seen order."""
import gzip
import http.client
import json
import time
from urllib.parse import urlsplit

import numpy as np

from run_public import (HERE, INPUT, MODELS, OUT, check, checkpoint, identity, matched, now, read, rt, save,
                        server, sha)
from prepare import SICK_REV, verify

DIMS = 1024
RECORD = DIMS*4


def corpus():
    verify('sickr')
    with gzip.open(INPUT/'sickr.jsonl.gz') as source:
        rows = [json.loads(line) for line in source]
    texts = list(dict.fromkeys(r[k] for r in rows for k in ('sentence1', 'sentence2')))
    check((len(rows), len(texts)) == (9927, 6077), 'Wrong SICK-R split')
    return rows, texts


def encode(v):
    rows, texts = corpus()
    folder = OUT/'sickr'/v
    spec = dict(**identity(v), task='sickr', revision=SICK_REV, data=sha(INPUT/'sickr.jsonl.gz'),
                split='test', pairs=len(rows), unique=len(texts), texts_sha=rt.digest(texts),
                pooling='mean', dims=DIMS, context=4096, slots=1, batch=512, ubatch=512,
                endpoint='/v1/embeddings', template=None, flash=True, offload=99, dtype='<f4')
    checkpoint(folder, spec)
    path = folder/'vectors.f32'
    size = path.stat().st_size if path.exists() else 0
    done, partial = divmod(size, RECORD)
    check(not partial and done <= len(texts), 'Damaged embedding cache')
    if done == len(texts):
        print('sickr', v, done, 'cached')
        return
    stamp, start = now(), time.perf_counter()
    with server(v, folder, embedding=True) as (base, mem), path.open('ab') as out:
        print(stamp, 'sickr', v, 'pending', len(texts)-done, 'global VRAM MiB', mem, flush=True)
        client = http.client.HTTPConnection('127.0.0.1', urlsplit(base).port, timeout=60)
        try:
            for index in range(done, len(texts)):
                body = json.dumps({'input': texts[index]}, ensure_ascii=False).encode()
                client.request('POST', '/v1/embeddings', body, {'Content-Type': 'application/json'})
                res = client.getresponse()
                check(res.status == 200, 'Embedding request failed')
                result = json.loads(res.read())
                vector = np.array(result['data'][0]['embedding'], dtype='<f4')
                check(vector.shape == (DIMS,) and np.isfinite(vector).all() and np.linalg.norm(vector) > 0,
                      'Invalid embedding')
                out.write(vector.tobytes())
                out.flush()
                if (index+1) % 500 == 0:
                    print('sickr', v, index+1, round(time.perf_counter()-start, 1), 's', flush=True)
        finally:
            client.close()
            save(folder/f'session-{done}.json', dict(start=stamp, end=now(), count=out.tell()//RECORD-done,
                                                     seconds=time.perf_counter()-start, global_vram_mib=mem))


def ranks(x):
    # Average ranks for ties. Pearson correlation is invariant to zero-based ranks.
    _, inverse, counts = np.unique(x, return_counts=True, return_inverse=True)
    return (counts.cumsum()-(counts+1)/2)[inverse]


def spearman(a, b):
    return float(np.corrcoef(ranks(a), ranks(b))[0, 1])


def score():
    RESULTS = HERE/'results'
    rows, texts = corpus()
    index = {s: i for i, s in enumerate(texts)}
    gold = np.array([r['score'] for r in rows])
    left, right = ([index[r[key]] for r in rows] for key in ('sentence1', 'sentence2'))
    report = dict(task='SICK-R', metric='cosine_spearman', n=len(rows), models={}, paired={})
    for v in MODELS:
        folder = OUT/'sickr'/v
        spec = matched('sickr', v)
        check(spec['texts_sha'] == rt.digest(texts) and spec['revision'] == SICK_REV, 'Corpus changed')
        path = folder/'vectors.f32'
        vectors = np.fromfile(path, dtype='<f4').reshape(len(texts), DIMS)
        norms = np.linalg.norm(vectors, axis=1)
        check(np.isfinite(vectors).all() and np.all(norms > 0), 'Vector cache')
        vectors /= norms[:, None]
        # Equivalent to 1 - paired_cosine_distances on normalized inputs.
        delta = vectors[left]-vectors[right]
        sims = 1 - .5*np.sum(delta*delta, axis=1)
        rho = spearman(gold, sims)
        np.save(folder/'cosine.npy', sims, allow_pickle=False)
        report['models'][v] = dict(protocol=spec, raw_sha256=sha(path), cosine_sha256=sha(folder/'cosine.npy'),
                                   sessions=[read(p) for p in sorted(folder.glob('session-*.json'))],
                                   rho=rho)
        print(v, rho)
    for a, b in [('control', 'v10'), ('control', 'Hybrid'), ('v10', 'Hybrid')]:
        x, y = (report['models'][v]['rho'] for v in [a, b])
        report['paired'][a+'-'+b] = dict(delta_rho=y-x, relative_pct=100*(y-x)/x if x else None)
    RESULTS.mkdir(exist_ok=True)
    save(RESULTS/'sickr.json', report)


if __name__ == '__main__':
    score()

"""Paired, exploratory uncertainty. Operates only on existing scores, never starts inference."""
import networkx as nx
import numpy as np

from run_public import HERE, MODELS, OUT, check, read, save, sha
from similarity import corpus, spearman

RESULTS = HERE/'results'
DRAWS = 2000
SEED = 42


def intervals(samples):
    return [float(x) for x in np.quantile(samples, [.025, .975])]


def summarize(scores):
    return dict(models={v: intervals(scores[:, i]) for i, v in enumerate(MODELS)},
                paired={MODELS[i]+'-'+MODELS[j]: intervals(scores[:, j]-scores[:, i])
                        for i, j in [(0, 1), (0, 2), (1, 2)]})


def sickr(report):
    data, _ = corpus()
    graph = nx.Graph((r['sentence1'], r['sentence2']) for r in data)
    node = {s: i for i, component in enumerate(nx.connected_components(graph)) for s in component}
    keys = np.array([node[r['sentence1']] for r in data])
    check(all(k == node[r['sentence2']] for k, r in zip(keys, data)), 'Disconnected pair')
    clusters = np.bincount(keys)
    group = np.split(np.argsort(keys), np.cumsum(clusters)[:-1])
    target = np.array([r['score'] for r in data])
    values = []
    for v in MODELS:
        path = OUT/'sickr'/v/'cosine.npy'
        ref = report['models'][v]
        check(sha(path) == ref['cosine_sha256'], 'Similarity digest')
        x = np.load(path, allow_pickle=False)
        check(abs(spearman(target, x)-ref['rho']) < 1e-10, 'Different score')
        values.append(x)
    random = np.random.default_rng(SEED)
    scores = np.empty((DRAWS, len(MODELS)))
    for i in range(DRAWS):
        sample = np.concatenate([group[k] for k in random.integers(0, len(group), size=len(group))])
        scores[i] = [spearman(target[sample], x[sample]) for x in values]
    return dict(**summarize(scores), unit='connected components of sentences', clusters=len(group),
                largest_cluster_pairs=int(max(clusters)), scale='rho')


def binary(report, metric):
    values = np.array([[int(c) for c in report['models'][v]['metrics'][metric]['flags']]
                       for v in MODELS], dtype=float)
    n = values.shape[1]
    random = np.random.default_rng(SEED)
    # Resample aligned prompts. Never split the instructions belonging to the same prompt.
    draws = random.integers(0, n, size=(DRAWS, n))
    scores = np.column_stack([x[draws].mean(axis=1)*100 for x in values])
    return dict(**summarize(scores), metric=metric, unit='prompt', scale='percent or pp')


def main():
    output = dict(seed=SEED, resamples=DRAWS, method='paired percentile bootstrap 95%')
    for task in ('ifeval', 'sickr', 'gsm8k'):
        path = RESULTS/(task+'.json')
        if not path.exists():
            continue
        report = read(path)
        previous = RESULTS/'intervals.json'
        old = read(previous) if previous.exists() else {}
        if old.get(task, {}).get('source_sha256') == sha(path) and old.get('seed') == SEED and old.get('resamples') == DRAWS:
            output[task] = old[task]
        else:
            result = sickr(report) if task == 'sickr' else binary(report, 'prompt_strict' if task == 'ifeval' else 'strict')
            output[task] = dict(**result, source_sha256=sha(path))
        if task == 'gsm8k' and 'flexible' not in output[task]:
            output[task]['flexible'] = binary(report, 'flexible')
        print(task, output[task]['paired'])
    save(RESULTS/'intervals.json', output)


if __name__ == '__main__':
    main()

"""Score complete paired cohorts from disk. No inference or external API."""
import collections
import json
import math
import random
import sys

from run_public import (HERE, INPUT, matched, MODELS, OUT, TEMPLATE, check, dataset, lines, read,
                        rt, save, sha)
from prepare import DEPS, IF_DIR, SCORER, verify

RESULTS = HERE/'results'


def responses(task, v):
    folder = OUT/task/v
    spec = matched(task, v)
    prompts, config = dataset(task)
    check(all(spec[k] == x for k, x in config.items()) and spec['template'] == TEMPLATE,
          'Input or template mismatch')
    path = folder/'responses.jsonl'
    rows = lines(path)
    by_id = {r['id']: r for r in rows}
    check(len(by_id) == len(rows) == len(prompts) == spec['n'], 'Incomplete or duplicated responses')
    ordered = []
    for key, prompt in prompts:
        row = by_id[key]
        payload = dict(model=spec['model'], messages=[dict(role='user', content=prompt)],
                       temperature=spec['temperature'], seed=spec['seed'], max_tokens=spec['max_tokens'],
                       stream=False, cache_prompt=False)
        if 'stop' in spec:
            payload['stop'] = spec['stop']
        check(row['prompt_sha'] == rt.digest(prompt) and row['request_hash'] == rt.digest(payload),
              f'Prompt or request mismatch at {key}')
        check(row['finish'] in ('stop', 'length') and isinstance(row['raw'], str), 'Incomplete generation')
        ordered.append(row)
    info = dict(protocol=spec, raw_sha256=sha(path), sessions=[read(p) for p in sorted(folder.glob('session-*.json'))],
                finish=dict(collections.Counter(r['finish'] for r in rows)),
                tokens=sum(r['generated'] for r in rows),
                input_tokens=sum(r['prompt'] for r in rows), max_prompt=max(r['prompt'] for r in rows),
                prompt_counts_hash=rt.digest([r['prompt'] for r in ordered]))
    return ordered, info


def ifeval(data, rows):
    sys.path[:0] = [str(OUT/'deps'), str(INPUT)]
    import nltk
    import langdetect
    from instruction_following_eval import evaluation_lib as evaluator
    nltk.data.path[:] = [str(INPUT)]
    random.seed(42)
    langdetect.DetectorFactory.seed = 42
    grades = {}
    for name, test in [('strict', evaluator.test_instruction_following_strict),
                       ('loose', evaluator.test_instruction_following_loose)]:
        flags = []
        for example, row in zip(data, rows, strict=True):
            item = evaluator.InputExample(**example)
            result = test(item, {item.prompt: row['raw']})
            flags.append(result.follow_instruction_list)
        grades['prompt_'+name] = [int(all(x)) for x in flags]
        grades['instruction_'+name] = [int(ok) for group in flags for ok in group]
    return grades


def mcnemar(wins, losses):
    n = wins+losses
    return min(1., 2*sum(math.comb(n, i) for i in range(min(wins, losses)+1)) / (1 << n))


def compare(a, b):
    wins = sum(y > x for x, y in zip(a, b, strict=True))
    losses = sum(x > y for x, y in zip(a, b, strict=True))
    return dict(wins=wins, losses=losses, p_exact=mcnemar(wins, losses),
                delta_pp=100*(wins-losses)/len(a),
                relative_pct=100*(wins-losses)/sum(a) if sum(a) else None)


def score(task):
    check(task in ('ifeval', 'gsm8k'), 'Only generative tasks use this scorer')
    verify(task)
    RESULTS.mkdir(exist_ok=True)
    report = dict(task=task, models={}, paired={})
    if task == 'ifeval':
        data = lines(INPUT/IF_DIR/'input_data.jsonl')
        report.update(scorer=SCORER, packages=DEPS, detector_seed=42,
                      order='input_data.jsonl, then instruction_id_list within prompt')
    else:
        from gsm import grade
        report.update(scorer='gsm.py', order='test.jsonl')
    flags = {}
    for v in MODELS:
        rows, info = responses(task, v)
        flags[v] = ifeval(data, rows) if task == 'ifeval' else grade(rows)
        info['metrics'] = {k: dict(correct=sum(x), n=len(x), pct=100*sum(x)/len(x),
                                   flags=''.join(map(str, x))) for k, x in flags[v].items()}
        report['models'][v] = info
        print(task, v, {k: (sum(x), len(x)) for k, x in flags[v].items()})
    check(len({x['prompt_counts_hash'] for x in report['models'].values()}) == 1,
          'Model prompt token counts differ')
    for a, b in [('control', 'v10'), ('control', 'Hybrid'), ('v10', 'Hybrid')]:
        # The independent pairing unit is a prompt. Several instructions can share one prompt.
        report['paired'][a+'-'+b] = {k: compare(x, flags[b][k]) for k, x in flags[a].items()
                                     if not k.startswith('instruction_')}
    save(RESULTS/(task+'.json'), report)
    print(json.dumps(report['paired'], indent=1))


if __name__ == '__main__':
    for task in sys.argv[1:] or ['ifeval']:
        score(task)

"""Resume from matching local checkpoints or check the portable summaries without a GPU."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
RAW = HERE.parents[1]/'benchmarks/international'
RESULTS = HERE/'results'
TASKS = {'ifeval': 541, 'sickr': 6077, 'gsm8k': 1319}
MODELS = ('control', 'v10', 'Hybrid')


def digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def raw_file(task, v):
    name = 'vectors.f32' if task == 'sickr' else 'responses.jsonl'
    return RAW/task/v/name


def count(task, v):
    path = raw_file(task, v)
    if not path.exists():
        return 0
    if task == 'sickr':
        n, tail = divmod(path.stat().st_size, 4096)
        if tail:
            raise ValueError('Partial float32 record. Inspect '+str(path))
        return n
    with path.open('rb') as source:
        return sum(line.endswith(b'\n') for line in source)


def verify(task, local=False):
    if not __debug__:
        raise RuntimeError('Run with assertions enabled')
    path = RESULTS/(task+'.json')
    report = read(path)
    intervals = read(RESULTS/'intervals.json')[task]
    assert intervals['source_sha256'] == digest(path)
    assert set(report['models']) == set(MODELS)
    locks = read(HERE.parent/'locked.json')['models']
    expected = report['models']['control']['protocol']
    for v, r in report['models'].items():
        spec = r['protocol']
        assert spec['sha256'] == locks[v]
        assert spec['params'] == 354483968 and spec['quant'] == 'Q4_K_M'
        assert all(spec[k] == value for k, value in expected.items() if k not in {'model', 'sha256', 'bytes'})
        assert spec['task'] == task
        if local:
            assert count(task, v) == TASKS[task] and digest(raw_file(task, v)) == r['raw_sha256']
            assert read(RAW/task/v/'protocol.json') == spec
        if task == 'sickr':
            assert spec['pairs'] == 9927 and spec['unique'] == 6077
            assert -1 <= r['rho'] <= 1
            if local:
                assert digest(RAW/task/v/'cosine.npy') == r['cosine_sha256']
        else:
            assert r['prompt_counts_hash'] == report['models']['control']['prompt_counts_hash']
            assert sum(r['finish'].values()) == spec['n'] == TASKS[task]
            assert r['max_prompt']+spec['max_tokens'] <= spec['context_per_slot']
            for name, metric in r['metrics'].items():
                bits = metric['flags']
                assert set(bits) <= set('01') and bits.count('1') == metric['correct']
                assert len(bits) == metric['n'] == (834 if name.startswith('instruction_') else spec['n'])
                assert math.isclose(100*bits.count('1')/len(bits), metric['pct'])
    for pair, scores in report['paired'].items():
        a, b = (report['models'][v] for v in pair.split('-'))
        if task == 'sickr':
            assert math.isclose(b['rho']-a['rho'], scores['delta_rho'])
            continue
        for name, stats in scores.items():
            x, y = [m['metrics'][name]['flags'] for m in (a, b)]
            assert stats['wins'] == sum(i < j for i, j in zip(x, y, strict=True))
            assert stats['losses'] == sum(i > j for i, j in zip(x, y, strict=True))
            delta = 100*(y.count('1')-x.count('1'))/len(x)
            assert math.isclose(delta, stats['delta_pp'])
            assert 0 <= stats['p_exact'] <= 1
    print(task, 'verified', 'including raw data' if local else 'summaries')


def call(script, *args):
    subprocess.run([sys.executable, '-X', 'utf8', '-u', str(HERE/(script+'.py')), *args], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('status', 'verify', 'resume'))
    parser.add_argument('--local', action='store_true', help='Also verify private raw files')
    parser.add_argument('--tasks', nargs='+', choices=TASKS, default=list(TASKS))
    options = parser.parse_args()
    for task in options.tasks:
        summary = RESULTS/(task+'.json')
        exists = summary.exists()
        if options.action == 'status':
            print(task, 'scored' if exists else 'pending',
                  ' '.join(f'{v}={count(task, v)}/{TASKS[task]}' for v in MODELS))
        elif options.action == 'verify':
            verify(task, options.local)
        elif exists:
            # A published summary alone never authorizes starting another full run.
            print(task, 'preserved')
        else:
            call('run_public', task)
            if task == 'sickr':
                call('similarity')
            else:
                call('score', task)
    if options.action == 'resume':
        call('uncertainty')
        for task in options.tasks:
            verify(task)
        call('dashboard')


if __name__ == '__main__':
    main()

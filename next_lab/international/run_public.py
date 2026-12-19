"""Matched public evaluations. All raw outputs and third-party assets stay under benchmarks/."""
import argparse
import concurrent.futures
import contextlib
import datetime
import json
import math
import os
from pathlib import Path
import platform
import socket
import subprocess
import sys
import time

if __name__ == '__main__':
    sys.modules['run_public'] = sys.modules[__name__]

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from measure import H, R, D, read, register, rt, sha
import wsp

OUT = R / 'benchmarks/international'
INPUT = OUT / 'input'
MODELS = ('control', 'v10', 'Hybrid')
TEMPLATE = '013eed60546434b6967e3483153d8c5c37abcb1d667f8b1f914683f2a9411531'
SLOTS = 8
CONTEXT = 2048
LIMIT = 1024
IF_REV = '49a903f099d140bc4793760b115ded6cc2845e2b'
IF_HASH = '67ffeee0fcb87c317c5b08a2de85557b4a7e96ada6178aa645b4954fe4b53d49'


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def save(path, obj):
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes((json.dumps(obj, indent=2, ensure_ascii=False) + '\n').encode('utf8'))
    tmp.replace(path)


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def lines(path):
    return [json.loads(x) for x in path.read_bytes().splitlines()]


def hardware():
    gpu = subprocess.check_output(['nvidia-smi', '--query-gpu=name,memory.total,driver_version',
                                   '--format=csv,noheader'], text=True).strip()
    import psutil
    return dict(gpu=gpu, os=platform.platform(), cpu=platform.processor(),
                ram=psutil.virtual_memory().total, python=platform.python_version())


def identity(v):
    model = register(v)
    digest = sha(model)
    check(digest == read(H/'locked.json')['models'][v], 'Frozen GGUF mismatch')
    check(sha(rt.SERVER) == read(D/f'{v}-dev.json')['engine'], 'llama-server mismatch')
    with model.open('rb') as f:
        meta, tensors = wsp.parse(f)
    params = sum(math.prod(s) for s, _, _ in tensors.values())
    check(params == 354483968 and meta['general.file_type'] == 15, 'Unexpected GGUF')
    with register('control').open('rb') as f:
        original, _ = wsp.parse(f)
    template = INPUT/'original.jinja'
    if not template.exists():
        template.write_bytes(original['tokenizer.chat_template'].encode())
    check(sha(template) == TEMPLATE, 'Wrong template')
    check(meta['tokenizer.ggml.tokens'] == original['tokenizer.ggml.tokens'], 'Vocabulary')
    return dict(model=model.name, sha256=digest, bytes=model.stat().st_size, params=params,
                quant='Q4_K_M', engine=sha(rt.SERVER), build='b12977 1579b0254',
                hardware=hardware())


@contextlib.contextmanager
def server(v, folder, embedding=False, context=CONTEXT):
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    args = [str(rt.SERVER), '-m', str(register(v)), '-ngl', '99', '-fa', 'on',
            '--host', '127.0.0.1', '--port', str(port)]
    if embedding:
        args += ['-c', '4096', '-np', '1', '--embeddings', '--pooling', 'mean',
                 '-b', '512', '-ub', '512']
    else:
        args += ['-np', str(SLOTS), '-c', str(context*SLOTS), '--no-context-shift',
                 '--cache-ram', '0', '--jinja', '--chat-template-file', str(INPUT/'original.jinja')]
    with (folder/'server.log').open('ab') as log:
        mem = dict(idle=rt.vram())
        check(mem['idle'] < 3000, 'GPU already busy')
        p = subprocess.Popen(args, stdout=log, stderr=log, cwd=rt.SERVER.parent)
        try:
            for _ in range(180):
                check(p.poll() is None, 'Server exited. See server.log')
                try:
                    if rt.lab.request(base+'/health', timeout=1).get('status') == 'ok':
                        break
                except OSError:
                    pass
                time.sleep(.5)
            else:
                raise TimeoutError('Server not ready')
            mem['loaded'] = rt.vram()
            yield base, mem
            mem['end'] = rt.vram()
        finally:
            if p.poll() is None:
                p.terminate()
                p.wait(timeout=20)


def dataset(task):
    if task == 'ifeval':
        path = INPUT/'instruction_following_eval/input_data.jsonl'
        check(sha(path) == IF_HASH, 'IFEval digest')
        rows = lines(path)
        check(len(rows) == 541 and sum(len(r['instruction_id_list']) for r in rows) == 834, 'IFEval count')
        return [(r['key'], r['prompt']) for r in rows], dict(revision=IF_REV, data=IF_HASH,
                                                              split='input_data.jsonl', shots=0)
    check(task == 'gsm8k', 'Unknown task')
    from gsm import examples
    return examples()


def matched(task, v):
    folder = OUT/task/v
    spec = read(folder/'protocol.json')
    reference = read(OUT/task/'control/protocol.json')
    unique = {'model', 'sha256', 'bytes'}
    check({k: x for k, x in spec.items() if k not in unique} ==
          {k: x for k, x in reference.items() if k not in unique}, 'Unmatched settings')
    check(spec['sha256'] == read(H/'locked.json')['models'][v] and
          spec['engine'] == read(D/f'{v}-dev.json')['engine'], 'Run identity mismatch')
    return spec


def checkpoint(folder, spec):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder/'protocol.json'
    if path.exists():
        check(read(path) == spec, 'Protocol differs. Refusing to mix runs')
    else:
        check(not any((folder/name).exists() for name in ('responses.jsonl', 'vectors.f32')),
              'Missing protocol for existing checkpoint')
        save(path, spec)


@contextlib.contextmanager
def single_runner():
    """Use an OS lock so a crashed controller never leaves a stale lock."""
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT/'controller.lock').open('a+b') as lock:
        lock.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError('Cannot lock the evaluation folder. Check for another controller.') from exc
        yield


def generate(task, v):
    prompts, config = dataset(task)
    # Five full demonstrations plus the longest question can exceed 1,024 input tokens.
    context = 4096 if task == 'gsm8k' else CONTEXT
    folder = OUT/task/v
    spec = dict(**identity(v), task=task, **config, n=len(prompts), template=TEMPLATE,
                temperature=0, seed=42, context_per_slot=context, slots=SLOTS, max_tokens=LIMIT,
                endpoint='/v1/chat/completions', cache_prompt=False, stream=False, flash=True,
                user_only=True, offload=99)
    checkpoint(folder, spec)
    by_id = dict(prompts)
    path = folder/'responses.jsonl'
    done = set()
    if path.exists():
        for row in lines(path):
            key = row['id']
            check(key not in done and row['prompt_sha'] == rt.digest(by_id[key]), 'Invalid checkpoint')
            done.add(key)
    todo = [(key, p) for key, p in prompts if key not in done]
    if not todo:
        print(task, v, len(done), 'cached')
        return
    start = time.perf_counter()
    stamp = now()
    with server(v, folder, context=context) as (base, mem):
        sample = rt.lab.request(base+'/apply-template',
                                {'messages': [{'role': 'user', 'content': prompts[0][1]}]})
        if v == 'control':
            save(folder/'render.json', sample)
        else:
            check(sample == read(OUT/task/'control/render.json'), 'Prompt rendering differs')

        def request(item):
            key, prompt = item
            if 'stop' in spec:
                payload = dict(model=spec['model'], messages=[dict(role='user', content=prompt)],
                               temperature=0, seed=42, max_tokens=LIMIT, stop=spec['stop'],
                               stream=False, cache_prompt=False)
                then = time.perf_counter()
                res = rt.lab.request(base+spec['endpoint'], payload)
                choice, usage = res['choices'][0], res['usage']
                response = dict(raw=choice['message']['content'] or '', finish=choice['finish_reason'],
                                prompt=usage['prompt_tokens'], generated=usage['completion_tokens'],
                                timing=res['timings'], wall_ms=round((time.perf_counter()-then)*1000, 3),
                                request_hash=rt.digest(payload))
            else:
                response = rt.call(base, v, prompt, LIMIT)
            check(response['prompt']+LIMIT <= context, 'Context too short')
            check(response['finish'] in ('stop', 'length'), 'Unexpected completion')
            return dict(id=key, prompt_sha=rt.digest(prompt), **response)

        print(stamp, task, v, 'pending', len(todo), 'global VRAM MiB', mem, flush=True)
        count = 0
        with path.open('ab') as out, concurrent.futures.ThreadPoolExecutor(SLOTS) as pool:
            pending = [pool.submit(request, item) for item in todo]
            try:
                for i, future in enumerate(concurrent.futures.as_completed(pending), 1):
                    row = future.result()
                    out.write((json.dumps(row, ensure_ascii=False)+'\n').encode())
                    out.flush()
                    count = i
                    if i % 50 == 0 or i in (1, len(todo)):
                        print(task, v, len(done)+i, round(time.perf_counter()-start, 1), 's', flush=True)
            finally:
                for job in pending:
                    job.cancel()
                if count < len(todo):
                    save(folder/f'session-{len(done)}.json', dict(start=stamp, end=now(), count=count,
                         seconds=time.perf_counter()-start, global_vram_mib=mem, interrupted=True))
    save(folder/f'session-{len(done)}.json', dict(start=stamp, end=now(), count=len(todo),
                                               seconds=time.perf_counter()-start, global_vram_mib=mem))


def run_tasks(tasks):
    for task in tasks:
        for model in MODELS:
            if task == 'sickr':
                from similarity import encode
                encode(model)
            else:
                generate(task, model)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tasks', nargs='+', choices=['ifeval', 'gsm8k', 'sickr'])
    args = parser.parse_args()
    with single_runner():
        run_tasks(args.tasks)

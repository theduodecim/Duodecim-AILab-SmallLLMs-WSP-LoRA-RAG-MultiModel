"""Local, dependency-free LFM benchmark. Python 3.9+."""
import argparse, csv, hashlib, html, json, os, re, shutil, socket, statistics, subprocess, sys, time, unicodedata, urllib.request
from datetime import datetime
from pathlib import Path

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
DEFAULT_MODEL=ROOT/'models'/'LFM2.5-350M-Q4_K_M.gguf'
DEFAULT_ENGINE=ROOT/'engines'/'llama.cpp'

def sha256(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''): h.update(chunk)
    return h.hexdigest()

def norm(s): return unicodedata.normalize('NFC',s.strip()).casefold()
def strict_json(s):
    def pairs(items):
        out={}
        for k,v in items:
            if k in out: raise ValueError('duplicate key')
            out[k]=v
        return out
    def bad(v): raise ValueError(v)
    return json.loads(s,object_pairs_hook=pairs,parse_constant=bad)
def equal(a,b):
    if type(a) is not type(b): return False
    if isinstance(a,dict): return a.keys()==b.keys() and all(equal(a[k],b[k]) for k in a)
    if isinstance(a,list): return len(a)==len(b) and all(equal(x,y) for x,y in zip(a,b))
    return a==b

def score(case,answer):
    kind,expected=case['kind'],case['expected']
    if not isinstance(answer,str): return False,False
    raw=answer.strip()
    if kind=='integer':
        strict=bool(re.fullmatch(r'-?\d+',raw)) and int(raw)==int(expected)
        # Secondary diagnostic: correct final integer in a non-compliant answer.
        nums=re.findall(r'(?<![\w.,])-?\d+(?![\w]|[.,]\d)',raw)
        relaxed=strict or bool(nums and int(nums[-1])==int(expected))
        return strict,relaxed
    if kind=='json':
        try: strict=equal(strict_json(raw),expected)
        except (ValueError,TypeError): strict=False
        relaxed=strict
        if not strict:
            fence=re.fullmatch(r'```(?:json)?\s*([\s\S]*?)\s*```',raw,re.I)
            if fence:
                try: relaxed=equal(strict_json(fence.group(1)),expected)
                except (ValueError,TypeError): pass
        return strict,relaxed
    if kind=='literal': return answer==expected,raw==expected
    strict=norm(raw)==norm(expected)
    return strict,strict or norm(raw.strip(' .!¡¿?"*'))==norm(expected)

def request(url,payload=None,timeout=120):
    data=None if payload is None else json.dumps(payload,ensure_ascii=False).encode('utf-8')
    req=urllib.request.Request(url,data=data,headers={'Content-Type':'application/json'})
    # Never use a system proxy for loopback requests.
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=timeout) as res:
        return json.load(res)

def report(out,meta,rows):
    categories={}
    for cat in dict.fromkeys(r['category'] for r in rows):
        group=[r for r in rows if r['category']==cat]
        categories[cat]={'n':len(group),'correct':sum(r['correct'] for r in group),'relaxed':sum(r['relaxed'] for r in group)}
    valid=[r for r in rows if not r.get('error')]
    speeds=[r['generation_tps'] for r in valid if r['generation_tps'] is not None]
    timed=[r for r in valid if r.get('generation_ms') and r.get('generated_tokens') is not None]
    total_ms=sum(r['generation_ms'] for r in timed)
    summary={'n':len(rows),'planned':meta['planned'],'errors':len(rows)-len(valid),'correct':sum(r['correct'] for r in rows),'relaxed':sum(r['relaxed'] for r in rows),'accuracy_pct':round(100*sum(r['correct'] for r in rows)/len(rows),2) if rows else None,'median_generation_tps':statistics.median(speeds) if speeds else None,'weighted_generation_tps':1000*sum(r['generated_tokens'] for r in timed)/total_ms if total_ms else None,'median_wall_ms':statistics.median(r['wall_ms'] for r in valid) if valid else None,'categories':categories}
    payload={'meta':meta,'summary':summary,'cases':rows}
    (out/'results.json').write_text(json.dumps(payload,ensure_ascii=False,indent=2),encoding='utf-8')
    if rows:
        with (out/'cases.csv').open('w',newline='',encoding='utf-8-sig') as f:
            writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
    esc=lambda s:html.escape(str(s))
    def fmt(v):return 'N/D' if v is None else f'{v:.2f}'
    cats=''.join(f'<tr><td>{esc(k)}</td><td>{v["correct"]}/{v["n"]}</td><td>{100*v["correct"]/v["n"]:.1f}%</td></tr>' for k,v in categories.items())
    details=''.join(f'<tr><td>{esc(r["id"])}</td><td>{esc(r["prompt"])}</td><td>{esc(r["expected"])}</td><td><pre>{esc(r["answer"])}</pre></td><td class="{"yes" if r["correct"] else "no"}">{"PASS" if r["correct"] else "FAIL"}</td><td>{fmt(r["generation_tps"])}</td><td>{esc(r["error"] or "")}</td></tr>' for r in rows)
    page=f'''<!doctype html><html lang="es"><meta charset="utf-8"><title>Small LLM Lab</title><style>body{{font:15px system-ui;background:#f4f6fa;color:#17243a;margin:32px auto;max-width:1200px;padding:0 16px}}h1{{font-size:30px}}.cards{{display:flex;gap:12px;flex-wrap:wrap}}.card,section{{background:white;border:1px solid #dce3ee;border-radius:12px;padding:20px;margin-bottom:16px}}.card{{min-width:160px;flex:1}}b{{display:block;font-size:28px;color:#174b79}}table{{border-collapse:collapse;width:100%;font-size:13px}}td,th{{text-align:left;padding:10px;border-bottom:1px solid #e0e6ef;vertical-align:top}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font:inherit}}.yes{{color:#08764d;font-weight:bold}}.no{{color:#b12e39;font-weight:bold}}small{{color:#52627a}}</style><h1>Small LLM Lab / {esc(meta['label'])}</h1><p>{esc(meta['model'])} · {esc(meta['split'])} · {esc(meta['status'])}</p><div class="cards"><div class="card">Precisión estricta<b>{fmt(summary['accuracy_pct'])}%</b>{summary['correct']}/{len(rows)} respuestas</div><div class="card">Generación ponderada<b>{fmt(summary['weighted_generation_tps'])}</b>tokens/s (timings API)</div><div class="card">Mediana por respuesta<b>{fmt(summary['median_generation_tps'])}</b>tokens/s</div><div class="card">Pruebas procesadas<b>{len(rows)}/{meta['planned']}</b>{summary['errors']} errores de ejecución</div></div><section><h2>Por categoría</h2><table><tr><th>Categoría</th><th>Aciertos</th><th>Precisión</th></tr>{cats}</table><p><small>La puntuación estricta combina exactitud y formato. El modo relajado es solo diagnóstico. No es una medida general de inteligencia.</small></p></section><section><h2>Detalle</h2><div style="overflow:auto"><table><tr><th>ID</th><th>Pregunta</th><th>Esperado</th><th>Respuesta</th><th>Estado</th><th>t/s</th><th>Error</th></tr>{details}</table></div></section></html>'''
    (out/'report.html').write_text(page,encoding='utf-8')
    return summary

def run(args):
    model=Path(args.model).resolve(); engine=Path(args.engine).resolve(); server=engine/'llama-server.exe'
    if not model.is_file() or not server.is_file(): raise SystemExit(f'Falta modelo o servidor: {model} / {server}')
    dataset=HERE/(args.split+'.json'); cases=json.loads(dataset.read_text(encoding='utf-8'))
    if args.limit: cases=cases[:args.limit]
    # Fixed holdout is read only on explicit request. Never use it to select patches.
    if args.label=='baseline' and args.split=='dev' and not args.limit:
        backup=ROOT/'backups'/model.name
        if backup.resolve()!=model:
            backup.parent.mkdir(exist_ok=True)
            if not backup.exists():
                print('Guardando copia original...',flush=True); tmp=backup.with_suffix('.tmp'); shutil.copy2(model,tmp); tmp.replace(backup)
            if sha256(backup)!=sha256(model): raise SystemExit('La copia original tiene otro SHA256. No se sobrescribió.')
    with socket.socket() as s: s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
    url=f'http://127.0.0.1:{port}'
    safe=re.sub(r'[^a-zA-Z0-9_-]','_',args.label)
    out=ROOT/'benchmarks'/f'{safe}-{args.split}-{datetime.now():%Y%m%d-%H%M%S-%f}';out.mkdir(parents=True)
    cmd=[str(server),'-m',str(model),'-ngl','99','-fa','on','-c','2048','-np','1','--host','127.0.0.1','--port',str(port)]
    meta={'label':args.label,'model':model.name,'model_sha256':sha256(model),'model_bytes':model.stat().st_size,'dataset_sha256':sha256(dataset),'engine_sha256':sha256(server),'engine':str(engine),'split':args.split,'planned':len(cases),'temperature':0,'seed':42,'max_tokens':256,'server_command':cmd,'status':'running'}
    rows=[]; process=None
    print(f'Resultados: {out}',flush=True)
    try:
        with (out/'server.log').open('wb') as log:
            process=subprocess.Popen(cmd,cwd=engine,stdout=log,stderr=subprocess.STDOUT)
            try:
                deadline=time.monotonic()+180
                while True:
                    if process.poll() is not None: raise RuntimeError('llama-server terminó; revisa server.log')
                    if time.monotonic()>deadline: raise RuntimeError('Timeout cargando modelo; revisa server.log')
                    try:
                        if request(url+'/health',timeout=2).get('status')=='ok': break
                    except (OSError,ValueError): pass
                    time.sleep(.5)
                def chat(prompt,max_tokens=256):
                    return request(url+'/v1/chat/completions',{'model':model.name,'messages':[{'role':'user','content':prompt}],'temperature':0,'seed':42,'max_tokens':max_tokens,'stream':False,'cache_prompt':False})
                chat('Responde solamente OK.',8) # warmup, not scored
                for case in cases:
                    start=time.perf_counter();answer=''; tps=ms=tokens=None;err=None; strict=relaxed=False
                    try:
                        response=chat(case['prompt']); answer=response['choices'][0]['message']['content'] or ''
                        strict,relaxed=score(case,answer); timing=response.get('timings') or {}; tps=timing.get('predicted_per_second'); ms=timing.get('predicted_ms');tokens=timing.get('predicted_n',response.get('usage',{}).get('completion_tokens'))
                    except Exception as e: err=f'{type(e).__name__}: {e}'
                    row={**case,'answer':answer,'correct':strict,'relaxed':relaxed,'generation_tps':tps,'generation_ms':ms,'generated_tokens':tokens,'wall_ms':round((time.perf_counter()-start)*1000,2),'error':err};rows.append(row)
                    with (out/'progress.jsonl').open('a',encoding='utf-8') as f: f.write(json.dumps(row,ensure_ascii=False)+'\n')
                    print(f'{len(rows):3}/{len(cases)} {case["id"]:25} {"ERROR" if err else "PASS" if strict else "FAIL"}  {tps if tps is not None else "N/D"} t/s',flush=True)
                    if process.poll() is not None: raise RuntimeError('Servidor detenido durante la prueba')
                meta['status']='complete' if not any(r['error'] for r in rows) else 'complete_with_errors'
            finally:
                if process.poll() is None:
                    process.terminate()
                    try: process.wait(timeout=10)
                    except subprocess.TimeoutExpired: process.kill();process.wait()
    except KeyboardInterrupt: meta['status']='interrupted';print('\nInterrumpido. Se guardarán resultados parciales.')
    except Exception as e: meta['status']='failed';meta['error']=str(e);print(str(e),file=sys.stderr)
    finally:
        summary=report(out,meta,rows); print(json.dumps(summary,ensure_ascii=False,indent=2));print(out/'report.html')
    if meta['status']!='complete': return 1
    return 0

def compare(args):
    a,b=[json.loads(Path(x).read_text(encoding='utf-8')) for x in (args.baseline,args.candidate)]
    if any(x['meta']['status']!='complete' for x in (a,b)): raise SystemExit('No se comparan ejecuciones incompletas o con errores.')
    if any(a['meta'][k]!=b['meta'][k] for k in ('dataset_sha256','split','planned','temperature','seed','max_tokens')) or [r['id'] for r in a['cases']]!=[r['id'] for r in b['cases']]: raise SystemExit('Las configuraciones o los casos no coinciden.')
    print('Métrica                       Original      Variante       Delta')
    for k in ('accuracy_pct','weighted_generation_tps','median_generation_tps','median_wall_ms'):
        x,y=a['summary'][k],b['summary'][k]
        if x is not None and y is not None: print(f'{k:28} {x:10.2f} {y:12.2f} {y-x:+12.2f}')
    for k,x in a['summary']['categories'].items():
        y=b['summary']['categories'][k]; print(f'{k:28} {x["correct"]}/{x["n"]} -> {y["correct"]}/{y["n"]}')
    print('SHA256 original:',a['meta']['model_sha256']);print('SHA256 variante:',b['meta']['model_sha256'])
    if a['meta']['engine_sha256']!=b['meta']['engine_sha256']: print('AVISO: ejecutables diferentes; no atribuir el cambio únicamente a los pesos.')
    if a['meta']['model_sha256']==b['meta']['model_sha256']: print('AVISO: mismos pesos (mismo archivo).')
    return 0

def main():
    parser=argparse.ArgumentParser(); sub=parser.add_subparsers(dest='action',required=True)
    p=sub.add_parser('run');p.add_argument('--model',default=str(DEFAULT_MODEL));p.add_argument('--engine',default=str(DEFAULT_ENGINE));p.add_argument('--label',default='baseline');p.add_argument('--split',choices=['dev','holdout'],default='dev');p.add_argument('--limit',type=int,choices=range(1,141),metavar='N');p.set_defaults(func=run)
    p=sub.add_parser('compare');p.add_argument('baseline');p.add_argument('candidate');p.set_defaults(func=compare)
    args=parser.parse_args();return args.func(args)
if __name__=='__main__': sys.exit(main())

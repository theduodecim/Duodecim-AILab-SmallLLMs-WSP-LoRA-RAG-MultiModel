"""Use the installed, read-only Strata profile, binding only to loopback. Own process lifetime."""
import json,os,sys,subprocess,time,urllib.request,urllib.error,psutil,socket
from pathlib import Path
HERE=Path(__file__).resolve().parent
OUT=HERE.parent/'benchmarks/next'
OUT.mkdir(exist_ok=True,parents=True)
ID='qwen4-35b-a3b-ud-iq4_xs'
URL='http://127.0.0.1:8080/v1'
def http(path,payload=None,timeout=120):
    req=urllib.request.Request(URL+path,headers={'Content-Type':'application/json'},data=None if payload is None else json.dumps(payload,ensure_ascii=False).encode())
    with urllib.request.urlopen(req,timeout=timeout) as response:return json.load(response)
def chat(prompt,limit=64,**kw):
    body=dict(model=ID,messages=[dict(role='user',content=prompt)],max_tokens=limit,temperature=0,seed=42,stream=False,reasoning_effort='none')
    body.update(kw)
    t=time.perf_counter()
    try:r=http('/chat/completions',body,130)
    except urllib.error.HTTPError as exc:raise RuntimeError((exc.code,exc.read()[:260])) from exc
    c=r['choices'][0]
    return dict(raw=c['message'].get('content',''),finish=c['finish_reason'],usage=r.get('usage'),wall_s=round(time.perf_counter()-t,3),
                fields=list(c),logprob_count=len(((c.get('logprobs') or {}).get('content') or [])))
def profile_settings():
    st=Path.home()/'AppData/Local/Strata'
    src=st/'install'/('strata-'+ID+'.json')
    cfg=json.loads(src.read_text(encoding='utf-8-sig'))
    assert cfg['model_name']==ID and cfg['port']==8080
    root=Path(cfg['cwd'])
    exe=st/'components/shapes/q4_lite/engine/0.1.83-windows-x86_64-cuda-cuda13/strata.exe'
    py=st/'terminal/current/python/python.exe'
    assert exe.is_file() and py.is_file() and Path(cfg['tokenizer']).is_dir()
    for i,key in enumerate(cfg['args']):
        if key in ('--pack','--native','--ple-gguf','--expert-profile','--native-dense-gguf'):assert Path(cfg['args'][i+1]).exists()
    cfg.update(exe=str(exe),log=str(OUT/'teacher-engine.log'))
    profile=OUT/'strata-local.json'
    profile.write_text(json.dumps(cfg),encoding='utf8')
    return cfg,root,py,profile

def launch():
    with socket.socket() as sock:
        assert sock.connect_ex(('127.0.0.1',8080))!=0,'Port in use. Leave existing server untouched.'
    cfg,root,py,profile=profile_settings()
    env=dict(os.environ,**cfg['env'])
    env.update(STRATA_KEEP_LEFTOVERS='1',STRATA_INSTALL_DIR=str(OUT),STRATA_OFFLINE='1',PYTHONDONTWRITEBYTECODE='1')
    with (OUT/'strata.log').open('ab') as log:
        p=subprocess.Popen([str(py),str(root/'serve/server.py'),'--engine','strata','--lazy','--offline','--config',str(profile),'--host','127.0.0.1','--port','8080'],
        cwd=root,env=env,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
        print('Started',p.pid,flush=True)
        try:
            for k in range(120):
                if p.poll()!=None:raise RuntimeError('See benchmarks/next/strata.log')
                try:
                    models=http('/models',timeout=2)
                    if ID in [x['id'] for x in models['data']]:break
                except OSError:pass
                time.sleep(1)
            else:raise TimeoutError('models')
            print(models,flush=True)
            probe='Escribí únicamente la palabra Faro.'
            a=chat(probe,8)
            print(a,flush=True)
            try: b=chat(probe,3,logprobs=True,top_logprobs=2)
            except Exception as ex:b=str(ex)
            print(b,flush=True)
            (HERE/'results/teacher_api.json').write_text(json.dumps(dict(models=models,chat=a,top2=b),ensure_ascii=False,indent=2),encoding='utf8')
            start=time.time()
            while time.time()-start<1800 and p.poll() is None:
                if (OUT/'release-teacher').exists():break
                time.sleep(2)
        finally:
            if p.poll() is None:
                proc=psutil.Process(p.pid)
                engine=[x for x in proc.children(recursive=True) if x.name().lower()=='strata.exe']
                p.terminate();p.wait(timeout=15)
                _,live=psutil.wait_procs(engine,timeout=8)
                for child in live:
                    if child.is_running():child.terminate()
            print('Released owned Strata server',flush=True)
if __name__=='__main__':launch()

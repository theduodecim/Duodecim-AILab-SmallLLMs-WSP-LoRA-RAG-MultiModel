"""Fetch only the official instruction-tuned snapshot. No HF credentials or remote code."""
import hashlib, json, os, shutil, sys, urllib.request, tempfile
from pathlib import Path

LAB = Path(__file__).resolve().parent
ROOT = LAB.parent
WORK = ROOT/'benchmarks/session4'
WORK.mkdir(exist_ok=True,parents=True)
MODEL = 'LiquidAI/LFM2.5-350M'
REV = '9921cd4d82c0e3986887aa4b376f9446729ef8a3'
BASE = ROOT/'models'/'LFM2.5-350M-native'/REV
WEIGHT = '1c9c77a4471a7f590f85240f74ed1fc26df7fbde88c3006724e2f93ca993ea4e'
FILES = ['LICENSE','config.json','generation_config.json','tokenizer.json','tokenizer_config.json','chat_template.jinja','model.safetensors']
def sha(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))
def dump(p,x):
    p.parent.mkdir(exist_ok=True,parents=True)
    tmp=p.with_suffix(p.suffix+'.part')
    tmp.write_bytes((json.dumps(x,indent=2,ensure_ascii=False,allow_nan=False)+'\n').encode())
    tmp.replace(p)
def verify():
    files={k:sha(BASE/k) for k in FILES}
    if files['model.safetensors']!=WEIGHT: raise ValueError('Native SHA-256 mismatch')
    c=read(BASE/'config.json')
    assert c['model_type']=='lfm2' and c['architectures']==['Lfm2ForCausalLM']
    assert (c['num_hidden_layers'],c['hidden_size'],c['eos_token_id'],c['vocab_size'])==(16,1024,7,65536)
    record=dict(model=MODEL,revision=REV,files=files)
    path=WORK/'native-lock.json'
    if path.exists(): assert read(path)==record
    else: dump(path,record)
    return record

def fetch():
    if not __debug__: raise RuntimeError('Assertions required')
    free=shutil.disk_usage(ROOT).free
    if free<10*1024**3: raise RuntimeError('Insufficient free workspace for training and export')
    print(MODEL,REV,'LFM1.0',free,'free bytes',flush=True)
    for name in FILES:
        path=BASE/name
        if path.exists():continue
        url=f'https://huggingface.co/{MODEL}/resolve/{REV}/{name}'
        print('GET',name,flush=True)
        with urllib.request.urlopen(url,timeout=45) as response:
            if response.headers.get('X-Repo-Commit',REV)!=REV: raise ValueError('Revision mismatch')
            BASE.mkdir(parents=True,exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=BASE,delete=False,suffix='.partial') as dest:
                shutil.copyfileobj(response,dest)
            tmp=Path(dest.name)
            if name=='model.safetensors' and sha(tmp)!=WEIGHT: raise ValueError('Native SHA-256 mismatch')
            if name.endswith('.json'):read(tmp)
            if name=='LICENSE' and 'Liquid' not in tmp.read_text(encoding='utf-8'): raise ValueError('license')
            if path.exists(): raise FileExistsError(path)
            tmp.rename(path)
    print(verify())
if __name__=='__main__':fetch()

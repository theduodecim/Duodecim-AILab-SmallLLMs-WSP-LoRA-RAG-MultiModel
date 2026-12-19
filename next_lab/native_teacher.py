"""Fallback to the local Strata engine's documented line API if its HTTP frontend fails."""
import os,subprocess,json,time,threading,sys
from pathlib import Path

from pilot import ID,groups,record,validate,D,HERE
from strata_local import OUT,profile_settings
from suites import grade,cases
def run():
    if all((D/f'batch-{n}.json').exists() for n,_,_ in groups()) and (HERE/'results/NGD29-teacher.json').exists():
        validate()
        return
    cfg,_,_,_=profile_settings()
    assert cfg['model_name']==ID
    assert not any(k in cfg['args'] for k in ('--expert-profile-save','--dump-logits'))
    sys.path.insert(0,str(Path(cfg['cwd'])/'tools'))
    from strata_tokenizer import Tokenizer
    pack=Path(cfg['tokenizer'])
    def read(n):return json.loads((pack/n).read_bytes())
    tc=read('tokenizer.json')
    vocab=read('vocab.json')
    words=sorted(vocab,key=vocab.get)
    tok=Tokenizer(words,(pack/'merges.txt').read_text(encoding='utf8').split(chr(10)),read('token_type.json'),tc['pre'],tc['special_ids'],normalizer=tc.get('normalizer'))
    assert tok.encode('<|im_end|>',parse_special=True)==[248046]
    log=(OUT/'qwen.log').open('ab')
    proc=subprocess.Popen([cfg['exe'],'--serve',*cfg['args'],'--greedy'],cwd=OUT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=log,env={**os.environ,**cfg['env']},text=True,encoding='utf8',errors='replace',creationflags=subprocess.CREATE_NO_WINDOW)
    timeout=threading.Timer(1350,proc.terminate)
    timeout.start()
    def line():
        x=proc.stdout.readline()
        if not x:raise RuntimeError(('teacher EOF',proc.poll()))
        log.write(x.encode());log.flush()
        return x.strip()
    def gen(prompt,limit):
        text='<|im_start|>system\nReasoning effort is set to off.<|im_end|>\n<|im_start|>user\n'+prompt.strip()+'<|im_end|>\n<|im_start|>assistant\n<think></think>'
        ids=tok.encode(text,parse_special=True)
        started=time.perf_counter()
        proc.stdin.write('GEN '+str(limit)+' '+','.join(map(str,ids))+'\n')
        proc.stdin.flush()
        answer=[]
        while True:
            s=line()
            if s.startswith('T '):answer.append(int(s.split()[1]))
            if s.startswith('DONE'):break
            if s.startswith(('ERR','BAD')):raise RuntimeError(s)
        raw=tok.decode(answer).removesuffix('<|im_end|>').strip()
        return dict(raw=raw,finish='stop' if len(answer)<limit else 'length',prompt_tokens=len(ids),generated=len(answer),wall_s=round(time.perf_counter()-started,3),done=s,backend='strata.exe --serve GEN',greedy=True,effort='off')
    try:
        while not line().startswith('READY'):pass
        print('READY',flush=True)
        test=gen('Return only the word Lake.',10)
        print(test,flush=True)
        assert test['raw'].strip().lower().startswith('lake')
        for n,_,msg in groups():
            if (D/f'batch-{n}.json').exists():continue
            a=gen(msg,240)
            record(n,msg,a)
            print(n,a['wall_s'],a['raw'][:65],flush=True)
        validate()
        for c in cases('dev')[::4]:
            path=HERE/'results'/(c['id']+'-teacher.json')
            if path.exists():continue
            pred=gen(c['prompt'],256)
            g=grade(c,pred['raw'])
            g['strict']=bool(g['strict'] and pred['finish']=='stop')
            with path.open('x',encoding='utf8') as f:json.dump(dict(id=c['id'],category=c['category'],g=g,**pred),f,ensure_ascii=False,indent=2)
            print('dev reference',c['id'],g['strict'],flush=True)
    finally:
        timeout.cancel()
        if proc.poll() is None:
            try:proc.stdin.write('QUIT\n');proc.stdin.flush();proc.wait(timeout=10)
            except (OSError,subprocess.TimeoutExpired):proc.terminate();proc.wait(timeout=20)
        log.close()
if __name__=='__main__':run()


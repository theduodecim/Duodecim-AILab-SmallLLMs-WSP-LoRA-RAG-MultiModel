"""Offline teacher-response distillation using PEFT. Export unconditionally forbidden on invalid data."""
from measure import R,H,B,D,rt,register,read,save,sha
from pilot import prompt,validate
from suites import cases
import sys,random,statistics as st,shutil,subprocess,os,gc,json,time,math
import train_local as t
from export_local import geometry,CONVERTER_REV,SRC,Q
os.environ['HF_HOME']=str(B/'hf')
os.environ['TOKENIZERS_PARALLELISM']='false'
SEED=641
def inputs():
    validate()
    def rows(p):return [json.loads(s) for s in p.read_text(encoding='utf8').splitlines()]
    def transform(row):
        return dict(id=row['id'],difficulty=row['difficulty'],messages=[dict(role='user',content=prompt(row)),dict(role='assistant',content=row['response'])])
    src=H/'data'
    train,valid=[[transform(r) for r in rows(src/(n+'.jsonl'))] for n in ('train','valid')]
    assert len(valid)==8
    rep=t.DATA/'train.jsonl'
    assert sha(rep)==read(t.DATA/'manifest.json')['splits']['train']['sha256']
    old=rows(rep)
    replay=[dict(x,difficulty=3) for k in sorted(set(r['area'] for r in old)) for x in [a for a in old if a['area']==k][:3]]
    train+=replay
    def norm(s):return ''.join(c for c in s.casefold() if c.isalnum())
    prompts=[norm(r['messages'][0]['content']) for r in train+valid]
    assert len(set(prompts))==len(prompts)
    # Blind equality test on input strings only, no scores, no old holdout.
    for bank in (read(R/'wsp_lab/dev.json'),read(R/'wsp_lab/s3/dev.json'),cases('dev'),cases('final')):
        assert set(prompts).isdisjoint(norm(r['prompt']) for r in bank)
    assert len(train)>=72
    return train,valid,dict(train=sha(src/'train.jsonl'),valid=sha(src/'valid.jsonl'),replay=sha(rep),replay_ids=[r['id'] for r in replay])
def train(v):
    assert v in ('Mixed','Curriculum')
    root=B/v
    if (root/'trained.json').exists():
        assert read(root/'trained.json')['data']==inputs()[2]
        return
    import torch,peft,transformers
    from peft import get_peft_model,LoraConfig
    start=time.time()
    a,b,hashes=inputs()
    env=t.verify()
    assert torch.cuda.is_available() and '1660 Ti' in torch.cuda.get_device_name()
    assert torch.cuda.mem_get_info()[0]>3000*2**20
    torch.manual_seed(SEED)
    random.Random(SEED).shuffle(a)
    if v=='Curriculum':a.sort(key=lambda r:r['difficulty'])
    tok,base=t.load_base()
    targets=[n for n,m in base.named_modules() if isinstance(m,torch.nn.Linear) and n.endswith(('.self_attn.q_proj','.self_attn.v_proj'))]
    assert len(targets)==12
    config=LoraConfig(r=8,lora_alpha=16,lora_dropout=.05,target_modules=targets,task_type='CAUSAL_LM',bias='none')
    model=get_peft_model(base,config)
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={'use_reentrant':False})
    params=[x for n,x in model.named_parameters() if x.requires_grad]
    assert len(params)==24 and all('lora_' in n for n,x in model.named_parameters() if x.requires_grad)
    trainset,valid=[[t.encode(tok,x) for x in rows] for rows in (a,b)]
    root.mkdir()
    meta=dict(order=[x['id'] for x in a],seed=SEED,data=hashes,trainable=sum(x.numel() for x in params),n=len(a),
        val_ids=[x['id'] for x in b],targets=targets,rank=8,alpha=16,dropout=.05,lr=.0001,accumulation=4,epochs=1,
        maximum=max(len(x) for x,y in trainset+valid),supervised=sum(len(y)-y.count(-100) for x,y in trainset),
        source=env,torch=torch.__version__,cuda=torch.version.cuda,gpu=torch.cuda.get_device_name(),peft=peft.__version__,transformers=transformers.__version__)
    torch.cuda.reset_peak_memory_stats()
    def loss():
        model.eval()
        with torch.no_grad():return st.mean(t.tensor_loss(model,p).item() for p in valid)
    initial=loss()
    print(v,'start',initial,meta['n'],flush=True)
    meta.update(initial=initial,steps=[],best=None)
    save(root/'setup.json',meta)
    opt=torch.optim.AdamW(params,lr=meta['lr'],weight_decay=0.)
    batches=[trainset[i:i+4] for i in range(0,len(a),4)]
    best=initial
    for j,batch in enumerate(batches,1):
        if time.time()-start>600:raise TimeoutError(v)
        opt.zero_grad(set_to_none=True)
        model.train()
        losses=[]
        for pair in batch:
            l=t.tensor_loss(model,pair)
            losses.append(l.item())
            (l/len(batch)).backward()
            del l
        norm=torch.nn.utils.clip_grad_norm_(params,1.0,error_if_nonfinite=True).item()
        opt.step()
        step=dict(step=j,loss=st.mean(losses),norm=norm)
        if j in (len(batches)//2,len(batches)):
            step['validation']=loss()
            target=root/f'step-{j}'
            model.save_pretrained(target,safe_serialization=True)
            step['adapter']=sha(target/'adapter_model.safetensors')
            if step['validation']<best:
                best=step['validation']
                meta['best']=j
            print(v,j,'valid',step['validation'],flush=True)
        meta['steps'].append(step)
        save(root/'progress.json',meta)
    meta.update(peak_bytes=torch.cuda.max_memory_allocated(),seconds=time.time()-start)
    save(D/f'{v}-train.json',meta)
    if not meta['best']:raise ValueError('No validation improvement')
    save(root/'trained.json',meta)
def export(v,parent,scale=1.):
    import torch
    from peft import PeftModel
    meta=read(B/parent/'trained.json')
    assert meta['source']==t.verify()
    root=B/v
    root.mkdir(exist_ok=True)
    adapter=B/parent/f"step-{meta['best']}"
    dst=register(v)
    assert sha(adapter/'adapter_model.safetensors')==meta['steps'][meta['best']-1]['adapter']
    assert subprocess.check_output(['git','-C',str(SRC),'rev-parse','HEAD'],text=True).strip()==CONVERTER_REV
    assert sha(Q)==read(t.WORK/'native/export.json')['quantizer']
    fp=root/'f16.gguf'
    out=root/'quantized.gguf'
    merged=root/'merged'
    if dst.exists():
        assert sha(dst)==read(D/(v+'-weights.json'))['sha256']
        return
    if not (root/'merge.json').exists():
        tok,base=t.load_base()
        model=PeftModel.from_pretrained(base,adapter,local_files_only=True)
        if scale!=1:
            assert scale==.5
            for m in model.modules():
                if hasattr(m,'lora_A'):m.set_scale('default',scale)
        pair=t.encode(tok,inputs()[1][0])
        before=t.signature(model,pair)
        net=model.merge_and_unload(safe_merge=True)
        after=t.signature(net,pair)
        torch.testing.assert_close(before,after,rtol=.002,atol=.002)
        assert sum(x.numel() for x in net.parameters())==354483968
        merged.mkdir()
        net.config.use_cache=True
        net.save_pretrained(merged,safe_serialization=True);tok.save_pretrained(merged)
        tr=dict(parent=parent,step=meta['best'],scale=scale,adapter=sha(adapter/'adapter_model.safetensors'),merged=sha(merged/'model.safetensors'),
            max_abs_merge=(before-after).abs().max().item(),converter=CONVERTER_REV,quantizer=sha(Q),parameters=t.PARAMS)
        save(root/'merge.json',tr)
        del model,base,net
        gc.collect();torch.cuda.empty_cache()
    tr=read(root/'merge.json')
    assert sha(merged/'model.safetensors')==tr['merged'] and tr['scale']==scale and tr['parent']==parent
    cpu=t.WORK/'converter-env/Scripts/python.exe'
    with (root/'conversion.log').open('ab') as log:
        if not (root/'f16.json').exists():
            assert not fp.exists()
            subprocess.run([str(cpu),str(SRC/'convert_hf_to_gguf.py'),str(merged),'--outtype','f16','--outfile',str(fp)],stdout=log,stderr=log,check=True,timeout=300)
            save(root/'f16.json',dict(sha256=sha(fp)))
        assert not out.exists() and sha(fp)==read(root/'f16.json')['sha256']
        subprocess.run([str(Q),str(fp),str(out),'Q4_K_M'],stdout=log,stderr=log,check=True,timeout=180)
    assert geometry(out)==geometry(register('native')) and abs(out.stat().st_size/229314688-1)<.03
    tr.update(sha256=sha(out),f16=sha(fp),bytes=out.stat().st_size)
    assert not dst.exists()
    out.rename(dst)
    save(D/f'{v}-weights.json',tr)
    print(v,tr['sha256'],flush=True)
if __name__=='__main__':
    assert __debug__ and shutil.disk_usage(B).free>5*2**30
    v=sys.argv[1]
    if v=='Half':export('Half',sys.argv[2],.5)
    else:
        train(v)
        gc.collect()
        export(v,v)


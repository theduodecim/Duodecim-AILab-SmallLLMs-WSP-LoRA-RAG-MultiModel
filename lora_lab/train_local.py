"""One smoke adapter, then one fresh pilot. Only the native official snapshot may be loaded."""
import os, sys, json, shutil, random, statistics, gc, subprocess
from native import LAB, WORK, BASE, MODEL, sha, read, dump, verify
from corpus import DATA
os.environ['HF_HUB_OFFLINE']='1'
os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
os.environ['HF_HOME']=str(WORK/'hf')
PARAMS=354483968
P=read(LAB/'pilot.json')
def require_env():
    if not __debug__ or sys.prefix==sys.base_prefix:raise RuntimeError('Run in isolated venv with assertions enabled')
    if not (BASE/'model.safetensors').is_file():
        raise FileNotFoundError(f'Missing pinned {MODEL} native safetensors. Run native.py in a network-enabled environment.')
    lock=verify()
    assert lock['model']==P['origin']
    import torch, transformers, peft
    if not torch.cuda.is_available(): raise RuntimeError('No CUDA device')
    gpu=torch.cuda.get_device_properties(0)
    assert '1660 Ti' in gpu.name
    versions=subprocess.check_output([sys.executable,'-m','pip','freeze'],text=True)
    return dict(torch=torch.__version__,cuda=torch.version.cuda,transformers=transformers.__version__,
                peft=peft.__version__,gpu=gpu.name,free_gpu=torch.cuda.mem_get_info()[0],
                lock=lock,packages=versions.splitlines(),config=P,training_script=sha(LAB/'train_local.py'),
                dataset=sha(DATA/'manifest.json'))

def load_base():
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer
    tok=AutoTokenizer.from_pretrained(BASE,local_files_only=True,trust_remote_code=False)
    assert tok.eos_token_id==7 and tok.convert_ids_to_tokens(7)=='<|im_end|>'
    model=AutoModelForCausalLM.from_pretrained(BASE,local_files_only=True,trust_remote_code=False,
          dtype=torch.float32,device_map={'':'cuda:0'},attn_implementation='eager')
    assert sum(p.numel() for p in model.parameters())==PARAMS and model.config.model_type=='lfm2'
    assert model.get_input_embeddings().weight.data_ptr()==model.get_output_embeddings().weight.data_ptr()
    model.config.use_cache=False
    return tok,model

def encode(tok,row):
    m=row['messages']
    def render(msgs,gen):
        return tok.apply_chat_template(msgs,tokenize=False,add_generation_prompt=gen)
    p=render(m[:1],True)
    t=render(m,False)
    assert t.startswith(p) and t.rstrip().endswith(tok.eos_token)
    assert t[len(p):].rstrip().removesuffix(tok.eos_token) in (m[1]['content'],'<think></think>'+m[1]['content'])
    prefix=tok.encode(p,add_special_tokens=False)
    ids=tok.encode(t,add_special_tokens=False)
    assert ids[:len(prefix)]==prefix and ids[len(prefix):].count(7)==1
    ids=ids[:ids.index(7,len(prefix))+1]
    labels=[-100]*len(prefix)+ids[len(prefix):]
    assert len(ids)<=P['max_length'] and len(ids)>len(prefix)+1 and labels[-1]==7
    assert all(x==-100 for x in labels[:len(prefix)]) and -100 not in labels[len(prefix):]
    return ids,labels

def smoke_rows():
    return [dict(messages=[dict(role='user',content=f'Imprimí sin comillas la clave de control «QG-{j}».'),
                           dict(role='assistant',content=f'QG-{j}')]) for j in range(940,946)]
def load_data(tok,split):
    path=DATA/f'{split}.jsonl'
    assert sha(path)==read(DATA/'manifest.json')['splits'][split]['sha256']
    return [encode(tok,json.loads(s)) for s in path.read_text(encoding='utf8').splitlines()]

def tensor_loss(model,example):
    import torch
    ids,labels=[torch.tensor([a],device='cuda',dtype=torch.long) for a in example]
    result=model(input_ids=ids,attention_mask=torch.ones_like(ids),labels=labels,use_cache=False)
    if not torch.isfinite(result.loss).item():raise FloatingPointError('Nonfinite loss')
    return result.loss

def signature(model,ex):
    import torch
    model.eval()
    with torch.no_grad():
        prefix=ex[0][:next(j for j,t in enumerate(ex[1]) if t!=-100)]
        x=torch.tensor([prefix],device='cuda',dtype=torch.long)
        return model(input_ids=x,attention_mask=torch.ones_like(x),use_cache=False).logits[0,-1].float().cpu()

def run(stage):
    assert stage in ('smoke','v1')
    env=require_env()
    import torch
    from peft import get_peft_model,LoraConfig,PeftModel
    smoke=stage=='smoke'
    root=WORK/stage
    if not smoke:
        assert read(WORK/'smoke/pass.json')['environment']['lock']==env['lock']
        check=read(LAB/'results/screen.json')
        assert check['frozen_manifest']==env['dataset']
        assert not any(val for key,val in check['counts'].items() if key not in ['pairs','with_label'])
    if (root/'pass.json').exists():
        old=read(root/'pass.json')
        assert old['environment']['lock']==env['lock'] and old['environment']['config']==P
        assert old['environment']['dataset']==env['dataset'] and old['adapter']==sha(root/'adapter/adapter_model.safetensors')
        print('Existing run verified',stage)
        return
    if root.exists():raise FileExistsError('Incomplete run retained for review. Use a separate workspace to retry.')
    if shutil.disk_usage(WORK).free<5*1024**3:raise RuntimeError('Disk space')
    torch.manual_seed(P['seed'])
    random.seed(P['seed'])
    torch.cuda.reset_peak_memory_stats()
    tok,base=load_base()
    targets=[n for n,module in base.named_modules() if isinstance(module,torch.nn.Linear)
             and n.endswith(('.self_attn.q_proj','.self_attn.v_proj'))]
    assert len(targets)==12 and {int(n.split('.')[-3]) for n in targets}=={2,5,8,10,12,14}
    config=LoraConfig(r=P['rank'],lora_alpha=P['alpha'],lora_dropout=P['dropout'],
                      target_modules=targets,task_type='CAUSAL_LM',bias='none')
    model=get_peft_model(base,config)
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={'use_reentrant':False})
    trainable=[x for n,x in model.named_parameters() if x.requires_grad]
    assert len(trainable)==24 and all('lora_' in n for n,x in model.named_parameters() if x.requires_grad)
    data=[encode(tok,r) for r in smoke_rows()] if smoke else load_data(tok,'train')
    valid=data if smoke else load_data(tok,'valid')
    acc=1 if smoke else P['accumulate']
    assert len(data)%acc==0 and P['epochs']==P['batch']==1
    assert len(data)==(P['smoke_steps'] if smoke else 384)
    root.mkdir()
    dump(root/'setup.json',dict(environment=env,trainable=sum(x.numel() for x in trainable),targets=targets,
         maximum=max(len(x) for x,y in data+valid),supervised=sum(len(y)-y.count(-100) for x,y in data)))
    def evaluate():
        model.eval()
        with torch.no_grad():return statistics.mean(tensor_loss(model,t).item() for t in valid)
    initial=evaluate()
    random.shuffle(data)
    model.train()
    optimizer=torch.optim.AdamW(trainable,lr=P['lr'],weight_decay=0.0)
    log=[]
    for j in range(0,len(data),acc):
        optimizer.zero_grad(set_to_none=True)
        losses=[]
        for pair in data[j:j+acc]:
            loss=tensor_loss(model,pair)
            losses.append(loss.item())
            (loss/acc).backward()
            del loss
        norm=torch.nn.utils.clip_grad_norm_(trainable,1.,error_if_nonfinite=True)
        optimizer.step()
        log.append(dict(step=len(log)+1,loss=statistics.mean(losses),norm=norm.item(),peak_bytes=torch.cuda.max_memory_allocated()))
        dump(root/'steps.json',log)
        print(stage,log[-1],flush=True)
    assert any(t['norm']>0 for t in log)
    end=evaluate()
    model.save_pretrained(root/'adapter',safe_serialization=True)
    sig=signature(model,data[0])
    del model,base,trainable,optimizer
    gc.collect();torch.cuda.empty_cache()
    _,fresh=load_base()
    restored=PeftModel.from_pretrained(fresh,root/'adapter',local_files_only=True)
    after=signature(restored,data[0])
    torch.testing.assert_close(sig,after,rtol=1e-4,atol=1e-4)
    result=dict(environment=env,steps=len(log),initial=initial,final=end,
        max_reload_error=(sig-after).abs().max().item(),peak_bytes=torch.cuda.max_memory_allocated(),
        reserved_bytes=torch.cuda.max_memory_reserved(),adapter=sha(root/'adapter/adapter_model.safetensors'))
    if not smoke and end>=initial:
        dump(root/'no-improvement.json',result)
        raise RuntimeError('No validation improvement. Stop.')
    dump(root/'pass.json',result)

if __name__=='__main__':run(sys.argv[1])

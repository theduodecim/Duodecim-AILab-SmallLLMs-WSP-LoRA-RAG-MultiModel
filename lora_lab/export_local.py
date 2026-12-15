"""Matched converter for the untrained native control and one merged pilot."""
from native import LAB, WORK, ROOT, BASE, sha, read, dump
from train_local import require_env, load_base, encode, signature, smoke_rows, PARAMS
from evaluate_local import MODELS, rt
import gc, subprocess, sys, math, shutil
CONVERTER_REV='1579b02545274244eb159d204218d8dfab37baf0'
SRC=WORK/'llama.cpp'
Q=rt.SERVER.with_name('llama-quantize.exe')

def geometry(path):
    with path.open('rb') as f:m,t=rt.wsp.parse(f)
    assert m['general.architecture']=='lfm2' and int(m['general.file_type'])==15
    assert int(m['tokenizer.ggml.eos_token_id'])==7 and m['tokenizer.chat_template']
    assert sum(math.prod(dims) for dims,typ,offset in t.values())==PARAMS
    return ({k:v[0] for k,v in t.items()},m['tokenizer.ggml.tokens'],m['tokenizer.chat_template'])

def convert(v):
    assert v in ('native','v1')
    env=require_env()
    import torch
    from peft import PeftModel
    root=WORK/v
    target=MODELS[v]
    if target.exists():
        assert sha(target)==read(root/'export.json')['sha256']
        return
    assert read(WORK/'smoke/pass.json')['environment']['lock']==env['lock']
    if v=='v1':
        assert read(root/'pass.json')['adapter']==sha(root/'adapter/adapter_model.safetensors')
        assert sha(MODELS['native'])==read(WORK/'native/export.json')['sha256']
    else:root.mkdir(exist_ok=True)
    converter=SRC/'convert_hf_to_gguf.py'
    assert subprocess.check_output(['git','-C',str(SRC),'rev-parse','HEAD'],text=True).strip()==CONVERTER_REV
    assert converter.is_file() and Q.is_file()
    if shutil.disk_usage(WORK).free<5*1024**3:raise RuntimeError('Disk space')
    tok,model=load_base()
    messages=smoke_rows()[:3]
    pairs=[encode(tok,row) for row in messages]
    def output(net):
        net.eval()
        result=[]
        with torch.no_grad():
            for ids,labels in pairs:
                x=torch.tensor([ids[:next(j for j,y in enumerate(labels) if y!=-100)]],device='cuda')
                y=net.generate(input_ids=x,attention_mask=torch.ones_like(x),do_sample=False,
                               max_new_tokens=48,use_cache=False,pad_token_id=0,eos_token_id=7)
                result.append(tok.decode(y[0,x.shape[1]:],skip_special_tokens=False))
        return result
    native=BASE
    trace=dict(source=env['lock'],converter=CONVERTER_REV,quantizer=sha(Q))
    if v=='v1':
        model=PeftModel.from_pretrained(model,root/'adapter',local_files_only=True)
        before=[signature(model,pair) for pair in pairs]
        trace['before_merge']=output(model)
        model=model.merge_and_unload(safe_merge=True)
        assert sum(p.numel() for p in model.parameters())==PARAMS
        after=[signature(model,pair) for pair in pairs]
        trace['max_abs_merge']=max((a-b).abs().max().item() for a,b in zip(before,after))
        for a,b in zip(before,after):torch.testing.assert_close(a,b,rtol=.002,atol=.002)
        native=root/'merged'
        native.mkdir()
        model.config.use_cache=True
        model.save_pretrained(native,safe_serialization=True)
        tok.save_pretrained(native)
        trace['merged_sha']=sha(native/'model.safetensors')
    trace['native_answers']=output(model)
    dump(root/'preconvert.json',trace)
    del model
    gc.collect();torch.cuda.empty_cache()
    fp=root/'f16.gguf'
    temp=root/'quantized.gguf'
    if fp.exists() or temp.exists():raise FileExistsError('Prior conversion retained for review')
    cpu=WORK/'converter-env/Scripts/python.exe'
    trace['converter_packages']=subprocess.check_output([str(cpu),'-m','pip','freeze'],text=True).splitlines()
    subprocess.run([str(cpu),str(converter),str(native),'--outtype','f16','--outfile',str(fp)],check=True)
    subprocess.run([str(Q),str(fp),str(temp),'Q4_K_M'],check=True)
    actual=geometry(temp)
    ref=geometry(MODELS['control'])
    assert actual[:2]==ref[:2] and (v=='native' or actual==geometry(MODELS['native']))
    trace.update(sha256=sha(temp),bytes=temp.stat().st_size,f16_sha=sha(fp),
                 template_match_v0=actual[2]==ref[2],parameters=PARAMS)
    if target.exists():raise FileExistsError(target)
    # Same volume, Windows rename fails if destination already exists.
    temp.rename(target)
    dump(root/'export.json',trace)
    with rt.serve(v,4096,'postquant') as (base,mem):
        trace['gguf_answers']=[rt.call(base,v,r['messages'][0]['content'],48)['raw'] for r in messages]
    trace['matching_text']=[a.replace('<|im_end|>','').strip()==b.strip() for a,b in zip(trace['native_answers'],trace['gguf_answers'])]
    dump(root/'export.json',trace)

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    convert(sys.argv[1])

"""Native only. Never mix with llama.cpp or select using the final battery."""
from train_local import require_env, load_base, WORK, read, sha, dump
from evaluate_local import score, S3

def run():
    env=require_env()
    import torch
    from peft import PeftModel
    pilot=read(WORK/'v1/pass.json')
    adapter=WORK/'v1/adapter'
    assert pilot['adapter']==sha(adapter/'adapter_model.safetensors')
    tok,model=load_base()
    cases=read(S3/'dev.json')
    for stage in ['native','v1']:
        if stage=='v1':model=PeftModel.from_pretrained(model,adapter,local_files_only=True)
        out=WORK/stage/'native_eval.json'
        if out.exists():continue
        model.eval()
        rows=[]
        with torch.inference_mode():
            for c in cases:
                user=[dict(role='user',content=c['prompt'])]
                text=tok.apply_chat_template(user,tokenize=False,add_generation_prompt=True)
                x=tok(text,return_tensors='pt',add_special_tokens=False).to('cuda')
                prompt=x.input_ids.shape[1]
                assert prompt+1024<=4096
                ids=model.generate(input_ids=x.input_ids,attention_mask=x.attention_mask,
                    max_new_tokens=1024,do_sample=False,pad_token_id=0,eos_token_id=7,use_cache=True)[0,prompt:]
                raw=tok.decode(ids,skip_special_tokens=False).removesuffix('<|im_end|>')
                pred=dict(raw=raw,finish='stop' if ids[-1].item()==7 else 'length')
                rows.append(dict(id=c['id'],**pred,graded=score.grade(c,pred)))
        dump(out,dict(backend='Transformers CUDA FP32',model=stage,rows=rows,
             summary=score.summary([x['graded'] for x in rows]),revision=env['lock']['revision']))
if __name__=='__main__':run()

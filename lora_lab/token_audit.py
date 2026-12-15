"""Check candidate training examples with V0's real GGUF tokenizer. Not a native training run."""
from evaluate_local import rt, check
from native import LAB, sha, read, dump
from corpus import DATA,generate
import statistics, json

def audit():
    check('control')
    sets=generate()
    manifest=read(DATA/'manifest.json')
    stats={}
    details=[]
    with rt.serve('control',2048,'corpus') as (base,mem):
        def fmt(msg):
            return rt.lab.request(base+'/apply-template',{'messages':msg})['prompt']
        def ids(text):
            return rt.lab.request(base+'/tokenize',{'content':text,'add_special':False,'parse_special':True})['tokens']
        assert ids('<|im_end|>')==[7]
        for key,items in sets.items():
            f=DATA/f'{key}.jsonl'
            assert sha(f)==manifest['splits'][key]['sha256']
            assert [json.loads(s) for s in f.read_text(encoding='utf8').splitlines()]==items
            totals=[];targets=[]
            for row in items:
                msgs=row['messages']
                a=fmt(msgs[:1])
                b=fmt(msgs)
                assert b.startswith(a) and b.endswith(msgs[1]['content']),row['id']
                # Server treats last assistant as continuation. Close it explicitly for this check.
                pre=ids(a)
                full=ids(b+'<|im_end|>')
                assert full[:len(pre)]==pre and full[-1]==7 and full[len(pre):].count(7)==1
                assert len(full)>len(pre)+1 and len(full)+1<=1024
                totals.append(len(full));targets.append(len(full)-len(pre))
                details.append(dict(id=row['id'],prefix=len(pre),target=targets[-1],total=len(full)))
            stats[key]=dict(n=len(items),longest=max(totals),median=statistics.median(totals),
                min_target=min(targets),max_target=max(targets),sum_target=sum(targets),
                target_ge256=sum(n>=256 for n in targets),over512=sum(n>512 for n in totals))
            print(key,stats[key],flush=True)
    dump(LAB/'results/tokenizer.json',dict(mode='V0 GGUF, add_special=false, assistant continuation + EOT',
          eos=7,manifest=sha(DATA/'manifest.json'),stats=stats,rows=details))

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    audit()

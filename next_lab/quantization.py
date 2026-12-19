"""Compare within-family F16 and dequantized Q4_K_M task vectors by projection."""
import os,sys,math
os.environ['OPENBLAS_NUM_THREADS']='1'
from measure import B,D,H,R,rt,sha,read,save,register
sys.path.insert(0,str(R/'benchmarks/session4/llama.cpp/gguf-py'))
import gguf,numpy as np
def scan(v):
    base=R/'benchmarks/session4/native'
    source=B/v if v!='v1' else R/'benchmarks/session4/v1'
    control=base/'f16.gguf'
    variant=source/'f16.gguf'
    record=read(source/'export.json') if v=='v1' else read(D/f'{v}-weights.json')
    assert sha(variant)==record.get('f16_sha',record.get('f16')) and sha(control)==read(base/'export.json')['f16_sha']
    objects=[gguf.GGUFReader(str(p)) for p in (control,variant,register('native'),register(v))]
    mappings=[{x.name:x for x in z.tensors} for z in objects]
    assert all(m.keys()==mappings[0].keys() for m in mappings)
    results={}
    def measures(s):
        x,y,xy=s
        return dict(f16_norm=math.sqrt(x),q4_norm=math.sqrt(y),cosine=xy/math.sqrt(x*y),relative_residual=math.sqrt(max(x+y-2*xy,0)/x))
    total=np.zeros(3,np.float64)
    for name in mappings[0]:
        if not ('.attn_q.' in name or '.attn_v.' in name):continue
        tensors=[m[name] for m in mappings]
        a,b,c,d=[gguf.dequantize(t.data,t.tensor_type).astype(np.float64).ravel() for t in tensors]
        x,y=b-a,d-c
        s=np.array([(x*x).sum(),(y*y).sum(),(x*y).sum()])
        total+=s
        results[name]=dict(size=int(x.size),type=tensors[-1].tensor_type.name,changed_q4=int(np.count_nonzero(y)),changed_f16=int(np.count_nonzero(x)),**measures(s))
    assert len(results)==12
    return dict(id=v,method='(variant - converted native) in matching GGUF coordinates',tensors=results,
        changed=sum(s['changed_q4'] for s in results.values()),**measures(total))
if __name__=='__main__':
    for v in sys.argv[1:]:
        out=D/f'{v}-quant.json'
        if out.exists():continue
        row=scan(v)
        save(out,row)
        print(v,{k:r for k,r in row.items() if k!='tensors'},flush=True)


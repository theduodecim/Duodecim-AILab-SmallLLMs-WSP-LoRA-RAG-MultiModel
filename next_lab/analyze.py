"""Matched differences for closed tasks and geometry of the unquantized low-rank updates."""
from measure import H,D,R,B,read,save,sha
import math,sys,collections,os,itertools
os.environ['OPENBLAS_NUM_THREADS']='1'
from safetensors.numpy import load_file
import numpy as np
def vectors(tag):
    if tag=='v1':p=R/'benchmarks/session4/v1/adapter'
    else:
        m=read(D/f'{tag}-train.json')
        p=B/tag/f"step-{m['best']}"
        assert sha(p/'adapter_model.safetensors')==m['steps'][m['best']-1]['adapter']
    cfg=read(p/'adapter_config.json')
    assert cfg['r']==8 and cfg['lora_alpha']==16
    weights=load_file(str(p/'adapter_model.safetensors'))
    return {k.split('.lora_B')[0]:(v.astype('float64')*2,weights[k.replace('lora_B','lora_A')].astype('float64'))
            for k,v in weights.items() if '.lora_B' in k}
def alignment(a,b):
    aa,bb=vectors(a),vectors(b)
    assert aa.keys()==bb.keys() and len(aa)==12
    def dot(x,y):
        # <B1 A1, B2 A2>F without materializing either dense matrix.
        return float(np.sum((x[0].T@y[0])*(x[1]@y[1].T)))
    def block(keys):
        x=math.sqrt(sum(dot(aa[k],aa[k]) for k in keys))
        y=math.sqrt(sum(dot(bb[k],bb[k]) for k in keys))
        return dict(norm_a=x,norm_b=y,cosine=sum(dot(aa[k],bb[k]) for k in keys)/x/y)
    return dict(a=a,b=b,global_values=block(list(aa)),projections={k:block([k]) for k in aa})
def tasks(v):
    dev=read(D/f'{v}-dev.json')
    def ok(rows,key='strict'):return {z['id']:bool(z.get('g',z)[key]) for z in rows}
    d=dict(history=ok(dev['history'],'correct'),s3=ok(dev['s3']['graded']),ng=ok(dev['new']))
    for split,k in [('final','new'),('professional','rows')]:
        f=D/f'{v}-{split}.json'
        if f.exists():d[split]=ok(read(f)[k])
    return d
def paired(ref,current):
    assert current.keys()==ref.keys()
    gains=[i for i in ref if not ref[i] and current[i]]
    losses=[i for i in ref if ref[i] and not current[i]]
    n=len(gains)+len(losses)
    p=min(1,2*sum(math.comb(n,x) for x in range(min(len(gains),len(losses))+1))/2**n)
    return dict(n=len(ref),gains=gains,losses=losses,delta_pp=100*(len(gains)-len(losses))/len(ref),two_sided_exact_p=p)
def run():
    models=read(H/'locked.json')['models']
    data={v:tasks(v) for v in models}
    comparisons={v:{base:{k:paired(data[base][k],x) for k,x in row.items() if k in data[base]}
        for base in ('control','v10','native','v1') if base!=v} for v,row in data.items()}
    save(H/'paired.json',comparisons)
    tags=[v for v in ('v1','Mixed','Curriculum') if v in models]
    save(H/'alignment.json',[alignment(a,b) for a,b in itertools.combinations(tags,2)])
if __name__=='__main__':run()


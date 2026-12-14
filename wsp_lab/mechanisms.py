"""Vocabulary contrast analysis without target answers. NumPy only, no gradients."""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
import numpy as np
import wsp

def q6(raw):
    blocks=np.frombuffer(raw,dtype=np.uint8).reshape(-1,210)
    low=blocks[:,:128].reshape(-1,2,2,32)
    low=np.concatenate([low&15,low>>4],axis=2)
    high=blocks[:,128:192].reshape(-1,2,1,32)
    high=(high>>np.array([0,2,4,6],dtype=np.uint8)[None,None,:,None])&3
    q=((high<<4)|low).reshape(-1,16,16).astype(np.float32)-32
    scales=blocks[:,192:208].view('i1').astype(np.float32)
    d=blocks[:,208:].copy().view('<f2').astype(np.float32)
    return (q*(scales*d)[:,:,None]).reshape(-1,256)

def contrast(f,meta,t):
    tokens=meta["tokenizer.ggml.tokens"]
    def matrix(ids):
        raw=[]
        for i in ids:
            f.seek(t["token_embd.weight"][2]+840*i)
            raw.append(f.read(840))
        return q6(b"".join(raw)).reshape(-1,1024)
    def group(numeric):
        parts=[]
        for length in (1,2,3):
            ids=[i for i,x in enumerate(tokens) if len(x)==length and x.isascii()
                 and (x.isdigit() if numeric else x.isalpha())]
            x=matrix(ids)
            parts.append(x-x.mean(0))
        return np.vstack(parts)
    return group(True), group(False)

def scores(pos,neg):
    a=pos.astype(np.float64).var(0)
    b=neg.astype(np.float64).var(0)
    return (a+1e-12)/(b+1e-12)

def projected(source,t,key,pos,neg):
    down=key.replace("ffn_up","ffn_down")
    assert t[down][:2]==((4608,1024),14)
    source.seek(t[down][2])
    w=q6(source.read(1024*18*210)).reshape(1024,4608)
    return scores(pos@w,neg@w)

def q4(raw):
    # Q4_K block contains two FP16 multipliers, eight pairs of six-bit
    # scale/min codes and eight groups of 32 four-bit values.
    b=np.frombuffer(raw,dtype=np.uint8).reshape(-1,144)
    d=b[:,:4].copy().view('<f2').astype(np.float32)
    a,m,c=np.split(b[:,4:16],3,axis=1)
    sc=np.concatenate([a&63,(c&15)|((a>>6)<<4)],axis=1)
    mi=np.concatenate([m&63,(c>>4)|((m>>6)<<4)],axis=1)
    q=b[:,16:].reshape(-1,4,32)
    q=np.stack([q&15,q>>4],axis=2).reshape(-1,8,32)
    return q*(sc*d[:,0:1])[:,:,None]-(mi*d[:,1:2])[:,:,None]

def apply(op,source,data,meta,t,changes,touched):
    import struct
    kind,key,factor,k=op
    if kind=="carry":
        assert t[key][:2]==((3,1024),0) and k==1
        start=t[key][2]
        source.seek(start)
        raw=source.read(12288)
        before=np.frombuffer(raw,dtype="<f4").reshape(1024,3)
        x=before.astype(np.float64)
        lengths=np.linalg.norm(x,axis=1)
        x[:,k]*=factor
        x*= (lengths / np.maximum(np.linalg.norm(x,axis=1),1e-30))[:,None]
        after=x.astype("<f4")
        assert np.allclose(np.linalg.norm(after,axis=1),lengths,rtol=1e-6)
        data[start:start+len(raw)]=after.tobytes()
        changes[start]=dict(tensor=key,offset=start,center_factor=factor,
                            changed=int(np.count_nonzero(before!=after)),
                            rms_before=np.sqrt(np.mean(before**2,axis=0)).tolist(),
                            rms_after=np.sqrt(np.mean(after**2,axis=0)).tolist())
        touched.append(key)
        return
    pos,neg=contrast(source,meta,t)
    if kind=="numeric_ffn":
        ratio=projected(source,t,key,pos,neg)
        coords=np.argsort(-ratio,kind="stable")[:k]
        if min(ratio[coords]) < 1.95:
            raise ValueError("Insufficient digit contrast")
        assert t[key][:2]==((1024,4608),12)
        for i in coords.tolist():
            off=t[key][2]+576*i
            source.seek(off)
            raw=source.read(576)
            for b in range(4):
                a,z=struct.unpack_from("<ee",raw,144*b)
                struct.pack_into("<ee",data,off+144*b,a*factor,z*factor)
            after=bytes(data[off:off+576])
            count=int(np.count_nonzero(q4(raw)!=q4(after)))
            changes[off]=dict(tensor=key,index=i,offset=off,factor=factor,
                              ratio=round(float(ratio[i]),5),changed=count)
        touched.append(key)
    elif kind=="numeric_norm":
        ratio=scores(pos,neg)
        coords=np.argsort(-ratio,kind="stable")[:k]
        assert t[key][:2]==((1024,),0)
        for i in coords.tolist():
            off=t[key][2]+4*i
            source.seek(off)
            before=struct.unpack("<f",source.read(4))[0]
            struct.pack_into("<f",data,off,before*factor)
            after=struct.unpack_from("<f",data,off)[0]
            changes[off]=dict(tensor=key,index=i,offset=off,before=before,after=after,
                              ratio=round(float(ratio[i]),5),changed=int(before!=after))
        touched.append(key)
    else:
        raise ValueError(kind)

if __name__=="__main__":
    with wsp.SOURCE.open("rb") as f:
        meta,t=wsp.parse(f)
        pos,neg=contrast(f,meta,t)
        print(pos.shape,neg.shape)
        r=scores(pos,neg)
        print("numeric variance ratios p50/p90/p95/max",np.percentile(r,[50,90,95,100]))
        print("highest",np.argsort(-r)[:12])
        f.seek(t["token_embd.weight"][2]+840*26298)
        raw=f.read(840)
        assert np.count_nonzero(q6(raw))==1009

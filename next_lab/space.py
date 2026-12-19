"""Transport the V10 delta only between matching LFM2 tensors, in their own GGUF coordinates."""
from measure import R,rt,register,D,read,sha,save
import math,struct,sys
def compose(parent,v,scale):
    assert __debug__ and scale in (0.5,1.0)
    src,dst=register(parent),register(v)
    spec=read(R/'wsp_lab/wsp-v10.json')
    assert sha(register('control'))==spec['original'] and sha(register('v10'))==spec['sha256']
    assert sha(src)==read(D/(parent+'-dev.json'))['sha256']
    if dst.exists():raise FileExistsError(dst)
    def tensors(name):
        with register(name).open('rb') as f:
            m,t=rt.wsp.parse(f)
        assert m['general.architecture']=='lfm2' and sum(math.prod(x[0]) for x in t.values())==354483968
        return t,m['tokenizer.ggml.tokens']
    base,vocab=tensors('control')
    assert tensors('v10')==(base,vocab)
    obj,toks=tensors(parent)
    assert toks==vocab
    edits=[]
    result=bytearray(src.read_bytes())
    with register('control').open('rb') as a,register('v10').open('rb') as b:
        for e in spec['edits']:
            k=e['tensor']
            shape,typ,start=base[k]
            assert obj[k][:2]==(shape,typ)
            off=e['offset']-start
            at=obj[k][2]+off
            if k=='token_embd.weight':
                assert typ==14 and off//840==e['row'] and off%210==208
                size,fmt,n=2,'e',1
                a.seek(start+off-208)
                block=a.read(210)
                assert result[at-208:at+2]==block
                active=rt.wsp.q6_nonzero(block)
            else:
                assert typ==0 and off==0 and (k.endswith('attn_q_norm.weight') or k.endswith('shortconv.conv.weight'))
                n=math.prod(shape)
                size,fmt=4*n,'f'
            a.seek(start+off);b.seek(start+off)
            x=a.read(size);y=b.read(size)
            assert result[at:at+size]==x
            code='<'+str(n)+fmt
            u,w=struct.unpack(code,x),struct.unpack(code,y)
            updated=y if scale==1 else struct.pack(code,*[i+scale*(j-i) for i,j in zip(u,w)])
            count=sum(i!=j for i,j in zip(u,struct.unpack(code,updated)))
            edits.append(dict(tensor=k,offset=at,row=e.get('row'),weights=active*count if typ==14 else count))
            result[at:at+size]=updated
    changed=sum(e['weights'] for e in edits)
    assert 0<changed<=spec['changed_weights']
    if scale==1:assert changed==spec['changed_weights']
    with dst.open('xb') as f:f.write(result)
    assert tensors(v)==(obj,vocab)
    save(D/(v+'-weights.json'),dict(sha256=sha(dst),parameters=354483968,bytes=len(result),parent=parent,parent_sha=sha(src),
        donor=spec['sha256'],origin=spec['original'],scale=scale,edits=edits,changed=changed,percent=100*changed/354483968))
    print(v,changed,sha(dst))
if __name__=='__main__':compose(sys.argv[1],sys.argv[2],float(sys.argv[3]))


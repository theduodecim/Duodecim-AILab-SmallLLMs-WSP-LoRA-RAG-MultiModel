"""Runtime assistance only. Do not mix these results into WSP selection."""
from runtime import *
from score import grade

def run():
    assert (H/"selection.json").is_file()
    task=next(c for c in read(H/"dev.json") if c["id"]=="D35")
    original=task["prompt"].splitlines()
    directive,src=original[0],original[1:]
    assert len(src)==26
    result=dict(source=task["id"],source_hash=digest(original),variants={})
    v="v10"
    assert sha(model(v))==read(H/"environment.json")["hashes"][model(v).name]
    with serve(v,4096,"context") as (base,mem):
        for tag,parts,tail in [("original",1,False),("instrucción_al_final",1,True),("fragmentos",7,True)]:
            start=time.perf_counter()
            step=(len(src)+parts-1)//parts
            spans=[]
            for i in range(0,len(src),step):
                lines=src[i:i+step]
                rule=directive.replace("26 fichas",f"{len(lines)} fichas")
                prompt="\n".join(lines+[rule] if tail else [rule]+lines)
                pred=call(base,v,prompt,1024)
                spans.append(dict(first=i+1,last=i+len(lines),prompt_text=prompt,**pred))
            # No source reinsertion, filtering, deduplication, correction or hidden answer.
            combined=dict(raw="\n".join(x["raw"] for x in spans),
                          finish="stop" if all(x["finish"]=="stop" for x in spans) else "length")
            score=grade(task,combined)
            result["variants"][tag]=dict(score=score,calls=len(spans),segments=spans,
                 prompt_tokens=sum(r["prompt"] for r in spans),generated=sum(r["generated"] for r in spans),
                 ms=round((time.perf_counter()-start)*1000,1),generation_ms=round(sum(r["timing"]["predicted_ms"] for r in spans),2),
                 prefill_ms=round(sum(r["timing"]["prompt_ms"] for r in spans),2))
            print(tag,score["requirements"],result["variants"][tag]["ms"])
    result["vram"]=mem
    save(H/"context.json",result)

if __name__=="__main__":run()

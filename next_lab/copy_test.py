"""Post-lock retention under length pressure. Free generation, no minimum, no schema."""
from measure import H,D,read,save,sha,rt,register
import json,sys
def run(v):
    lock=read(H/'locked.json')
    assert lock['models'][v]==sha(register(v))
    out=D/f'{v}-copy.json'
    if out.exists():return
    responses=[]
    with rt.serve(v,4096,'copy') as (base,mem):
        for i in range(3):
            entries=[f"Celda {j:02d} | bandeja {((j+7)*13+i*5)%89+10} | grupo {'ABCDEF'[(j*5+i)%6]}" for j in range(1,31)]
            prompt='Transcribe estas 30 líneas sin cambiar ningún carácter. Devuelve solo las 30 líneas, sin título ni Markdown. Conserva cada número y el orden original.\n\n'+'\n'.join(entries)
            r=rt.call(base,v,prompt,768)
            lines=r['raw'].strip().splitlines()
            responses.append(dict(prompt_text=prompt,exact=lines==entries,matching_positions=sum(a==b for a,b in zip(lines,entries)),lines=len(lines),**r))
    save(out,dict(sha256=sha(register(v)),responses=responses))
    print(v,[(x['matching_positions'],x['generated'],x['finish'],round(x['timing']['predicted_per_second'])) for x in responses],flush=True)
if __name__=='__main__':
    for v in ['control','v10',read(H/'locked.json')['selected']]:run(v)


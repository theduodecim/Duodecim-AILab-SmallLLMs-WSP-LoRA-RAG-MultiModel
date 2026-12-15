from runtime import *

def document_conditions():
    constants={}
    for node in ast.parse((R/"nano_agent/agent.py").read_text(encoding="utf-8-sig")).body:
        if isinstance(node,ast.Assign) and getattr(node.targets[0],"id",None) in ("PDF_SYSTEM","PDF_CONTENT_SCHEMA"):
            constants[node.targets[0].id]=ast.literal_eval(node.value)
    return constants
sysdata=document_conditions()
system=sysdata["PDF_SYSTEM"]
schema=sysdata["PDF_CONTENT_SCHEMA"]
jobs=[
"Creá prueba.pdf como guía educativa de una clase ficticia sobre planificación. Incluí título, dos secciones con explicación, objetivo, ejemplo sencillo, tres pasos y dos recomendaciones. Explicá los conceptos sin afirmar que ocurrió una clase real.",
"Creá prueba_contenido.pdf basándote exclusivamente en estas notas ficticias. Conservá los dos conceptos, una tabla con ambas filas, el diagrama y las dos recomendaciones. Título: Turno Sur. Conceptos: lote es un grupo de cajas; merma es la pérdida por daño. Tabla: sector | cajas; Norte | 18; Sur | 27. Diagrama: Recibir > Pesar > Guardar. Recomendaciones: calibrar la balanza y registrar roturas."
]
def examine(v,ctx):
    records=[]
    with serve(v,ctx,"docs") as (base,mem):
        for n,prompt in enumerate(jobs):
            for mode,budget,temp in ([("libre",1100,0),("estructura",1100,0),("json",1100,0),
                                     ("json",256,0),("json",1100,.3)] if ctx==2048 else [("json",1100,0)]):
                sysmsg=system.replace("Devuelve JSON con title y content.","Devuelve el título y el contenido directamente como texto libre.") if mode=="libre" else system
                constraint=schema if mode=="json" else None
                turn=[dict(role="system",content=sysmsg),dict(role="user",content=prompt)]
                formatted=lab.request(base+"/apply-template",dict(messages=turn))["prompt"]
                ans=call(base,v,prompt,budget,sysmsg,constraint,temp)
                error=None
                if mode!="libre":
                    try:
                        obj=lab.strict_json(ans["raw"])
                        if not isinstance(obj,dict) or set(obj)!={"title","content"} or not all(type(x)==str for x in obj.values()):
                            error="schema"
                    except (TypeError,ValueError) as e:error=str(e)
                row=dict(v=v,task=n,ctx=ctx,mode=mode,limit=budget,temp=temp,formatted=formatted,
                         parse_error=error,room=ctx-ans["prompt"],**ans)
                if mode=="json" and temp==0 and budget==1100:
                    native=lab.request(base+"/completion",dict(prompt=formatted,temperature=0,seed=42,n_predict=budget,
                             return_tokens=True,json_schema=schema,cache_prompt=False,stream=False))
                    row["native"]={k:native.get(k) for k in ("stop_type","stopped_eos","stopped_limit","stopping_word","tokens","tokens_evaluated","tokens_predicted","truncated","content")}
                    row["native"]["identical"]=native["content"]==ans["raw"]
                print(v,n,ctx,mode,budget,temp,ans["generated"],ans["finish"],error,flush=True)
                records.append(row)
    return dict(vram_mib=mem,records=records)
if __name__=="__main__":
    for v in ("control","v10"):
        for ctx in (2048,4096,8192):
            dest=H/f"docs-{v}-{ctx}.json"
            if not dest.exists(): save(dest,examine(v,ctx))

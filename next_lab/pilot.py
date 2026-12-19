"""Frozen synthetic prompts and answer checks, independent of eval content."""
import json, re, hashlib, statistics, sys
from pathlib import Path
from collections import Counter
from strata_local import HERE,ID,chat,http
D=HERE/'data'
D.mkdir(exist_ok=True)
def tasks():
    rows=[]
    def add(area,level,instruction,data,target):
        rows.append(dict(id=f'ng1-{len(rows)+1:03}',category=area,difficulty=level,instruction=instruction,input=data,target=target))
    for i,(a,b,c) in enumerate([('Aro','Lima','Nilo'),('Perla','Rojo','Ocre'),('Beto','Lola','Rita'),('Opal','Emil','Luz')]):
        add('logic',2,'Devuelve solo el nombre que llegó en segundo lugar.',f'{b} llegó después de {a} y antes de {c}. Solo corrieron esos tres.',b)
        add('logic',1,'Escribe solo verdadero o falso.',f'Todo {a} es {b}. Ningún {b} es {c}. ¿Puede un {a} ser {c}?','falso')
        add('logic',3,'Return only the name of the shortest.',f'{c} is taller than {b}. {a} is taller than {c}.' if i%2 else f'{c} is shorter than {b}. {b} is shorter than {a}.',b if i%2 else c)
    for a,b in [(7,4),(11,8),(13,6),(9,5)]:
        add('math',2,'Responde únicamente con un entero.',f'X vale {a}. Guarda X en Y. Suma {b} a X. ¿Cuánto vale Y?',str(a))
        add('math',1,'Return just the number.',f'Evaluate ({a} - 2) * {b} + 1.',str((a-2)*b+1))
        add('math',3,'Solo el saldo en cifras.',f'Hay {a} cajas de {b} tazas. Se rompe una taza de cada caja y se agregan otras 3 tazas.',str(a*(b-1)+3))
    for i,n in enumerate([3,6,8]):
        add('code',2,'Solo la salida de Python.',f'print(sum(range(1,{n})))',str(sum(range(1,n))))
        add('code',2,'Only the value printed by Node.js.',f'console.log([2,{n},11].filter(x=>x>5).length)',str(int(n>5)+1))
        add('code',1,'Escribe solo el valor de la expresión JavaScript.',f'"campanas".slice(1,{n})','campanas'[1:n])
        add('code',3,'Return only the inferred primitive type in TypeScript.',f'const a{i} = {n}; let b{i} = '+['String','Boolean','Number'][i]+f'(a{i}); Type of b{i}?',['string','boolean','number'][i])
    for a,b,c in [('hilo','nuez','lago'),('nube','pez','clavo'),('río','ojo','pino'),('faro','isla','miel')]:
        add('instruction',2,'Omite la segunda palabra y une las demás en mayúsculas con una barra sin espacios.',f'{a} {b} {c}',a.upper()+'/'+c.upper())
        add('instruction',1,'Devuelve únicamente la inicial de cada palabra, sin espacios.',f'{b} {c} {a}',b[0]+c[0]+a[0])
        add('instruction',3,'Reverse word order. Use commas without spaces. No extra text.',f'{c} {a} {b}',f'{b},{a},{c}')
    for s,y in [('Ayer el tren (llegó/llegará) a tiempo.','llegó'),('Se (venden/vende) dos fincas.','venden'),('La cantante (ensayó/ensayaron) el lunes.','ensayó'),('Ojalá (salga/sale) bien.','salga'),('We (was/were) late.','were'),('She (does/do) her best.','does'),('One (child/children) smiled.','child'),('I have (saw/seen) it.','seen')]:
        add('language',1,'Elige solo la palabra correcta entre paréntesis.',s,y)
    for n,tag in [(35,'oro'),(41,'lila'),(63,'ocre'),(74,'gris')]:
        add('structure',3,'Elige la herramienta medir o contar. Solo JSON con claves tool y n (entero).',f'Contabiliza {n} cajas.',dict(tool='contar',n=n))
        add('structure',2,'Redacta solo un título Markdown de nivel dos. Mantén las minúsculas.',f'Color {tag}. Usa únicamente el nombre del color como título.','## '+tag)
    for i,(a,b,c) in enumerate([('Cora','abril','mayo'),('Simón','lunes','martes'),('Inés','agosto','junio'),('Hugo','enero','julio')]):
        add('documents',4,'Extrae solo JSON con responsable y fecha. Aplica la última corrección.',f'Acta de {a}. Borrador para {b}. Corregido a {c}. Responsable: {a}.',dict(responsable=a,fecha=c))
        add('documents',4,'Solo JSON con fecha y costo. Si falta un dato o hay conflicto sin resolver usa null.',f'El informe de {a} propone {b}. El otro informe propone {c}. No se eligió fecha. Importe {i+14}.',dict(fecha=None,costo=i+14))
    for a,b,c in [('Riego','filtrar','medir'),('Cocina','pesar','hornear'),('Tejido','cortar','coser'),('Audio','grabar','editar')]:
        add('summary',5,'Sintetiza en una línea con este patrón exacto: Tema | acción inicial | acción final.',f'Taller de {a}. Tras la bienvenida hay que {b}. Cerramos con la tarea de {c}.',f'{a} | {b} | {c}')
        add('summary',5,'Resume el taller en JSON con tema y pasos (lista de dos verbos). Sin comentarios.',f'{a}. Primero se debe {b}, al final corresponde {c}. Después habrá café.',dict(tema=a,pasos=[b,c]))
    assert len(rows)==len(set(prompt(r) for r in rows))==80
    return rows
def prompt(r):return r['instruction']+'\n'+r['input']
def groups():
    rows=tasks()
    for i in range(0,len(rows),8):
        batch=rows[i:i+8]
        msg='Resuelve ocho ejercicios independientes. Devuelve exactamente ocho líneas en orden, una respuesta por línea, sin numeración ni bloques de código. JSON siempre compacto en una línea.\n'+ '\n'.join(str(j+1)+') '+prompt(r).replace('\n',' ') for j,r in enumerate(batch))
        yield str(i//8+1).zfill(2),batch,msg
def match(s,y):
    if isinstance(y,str):return s==y
    try:
        def unique(pairs):
            assert len(dict(pairs))==len(pairs)
            return dict(pairs)
        return json.dumps(json.loads(s,object_pairs_hook=unique),sort_keys=True)==json.dumps(y,sort_keys=True)
    except (ValueError,AssertionError):return False
def record(n,msg,ans):
    out=D/f'batch-{n}.json'
    with out.open('x',encoding='utf8') as f:json.dump(dict(prompt=msg,teacher=ID,**ans),f,ensure_ascii=False,indent=2)
def validate():
    accepted=[]; rejected=[]
    for n,rows,msg in groups():
        ans=json.loads((D/f'batch-{n}.json').read_bytes())
        assert ans['prompt']==msg and ans['teacher']==ID
        parts=[x.strip() for x in ans['raw'].splitlines() if x.strip()]
        for i,r in enumerate(rows):
            reason='line_count' if len(parts)!=8 else 'truncated' if ans['finish']!='stop' else None
            s=re.sub(r'^[1-8][.)] +','',parts[i]) if not reason else ''
            y=r.pop('target')
            if not reason and not match(s,y):reason='mismatch'
            x=dict(**r,response=s,teacher=ID,version='NG1',batch=n,method='json_exact' if isinstance(y,dict) else 'exact',status=reason or 'valid')
            (rejected if reason else accepted).append(x)
    print(Counter(x['category'] for x in accepted),len(accepted),'valid',len(rejected),'rejects')
    for name,data in [('rejects',rejected),('validated',accepted)]:
        write(name,data)
    assert len(accepted)>=50
    valid=[next(x for x in reversed(accepted) if x['category']==k) for k in sorted(set(x['category'] for x in accepted))]
    train=[x for x in accepted if x not in valid]
    write('train',train);write('valid',valid)
def write(name,data):
    path=D/(name+'.jsonl')
    raw=''.join(json.dumps(x,ensure_ascii=False)+'\n' for x in data).encode()
    if path.exists():assert path.read_bytes()==raw
    else:path.write_bytes(raw)
if __name__=='__main__':
    if 'api' in sys.argv:
        assert ID in [x['id'] for x in http('/models')['data']]
        for n,rows,msg in groups():
            if not (D/f'batch-{n}.json').exists():record(n,msg,dict(backend='Strata HTTP',**chat(msg,240)))
    validate()


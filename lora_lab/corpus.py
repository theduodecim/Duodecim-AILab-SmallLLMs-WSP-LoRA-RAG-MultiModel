"""Deterministic Spanish synthetic pairs. Reads no benchmark data."""
from native import LAB, sha, dump
from collections import Counter
import random, json, datetime, math
SEED=412143
DATA=LAB/'data'
NAMES="Dalia Saúl Helena Iván Celia Emilio Jonás Alba Teresa Leonor Gino Mauro Estela Lidia Octavio Belén Malena Noelia Lucía Ramiro Facundo Mariel Ismael Joaquín".split()
NOUNS="cofre cobre cable vidrio jabón peine lápiz libro papel hilo arco botón panel globo sobre tubo nogal sello pincel vaso corcho tambor telar balde naipe dado laurel mantel clavel limón".split()
AGREE="redonda/redondas feliz/felices veloz/veloces fácil/fáciles capaz/capaces azul/azules joven/jóvenes común/comunes sutil/sutiles marrón/marrones frágil/frágiles fría/frías grande/grandes plana/planas gris/grises útil/útiles".split()
OPS={
 'alfabeto':['ordenar por apellido','ordenar títulos de la A a la Z','dar orden léxico a las entradas','poner nombres en orden alfabético'],
 'duración':['calcular el lapso entre dos fechas','obtener los minutos que dura una visita','medir cuánto tiempo pasó','hallar los días entre inicio y fin'],
 'duplicados':['eliminar nombres repetidos','dejar una copia de cada código','quitar repeticiones de una columna','depurar entradas idénticas'],
 'unidades':['expresar kilómetros en metros','convertir litros a mililitros','transformar horas a segundos','dar el equivalente de gramos en kilos']}
def obj(**kw):return json.dumps(kw,ensure_ascii=False,separators=(',',':'))
join='\n'.join

def generate():
    r=random.Random(SEED)
    rows=[]
    for i in range(16):
        def add(area,family,prompt,answer,valid=False):
            row=dict(id=f'{family}-{i:02d}',family=family,area=area,
                     messages=[dict(role='user',content=prompt),dict(role='assistant',content=str(answer))])
            rows.append(('valid' if valid else 'train',row))
        a,b,c,d=r.sample(NAMES,4)
        x,y,z,w=r.sample(range(12,83),4)
        m,n,k,h=r.sample(NOUNS,4)
        code=f'{r.choice("JKLPWY")}{i+73}-{x}'
        dep=r.sample(["hilado","estampado","cerámica","barnizado","secado","pulido"],3)
        people=[a,b,c]
        idx=i%3
        folders=[f'{j+31+i*3}Q' for j in range(3)]
        entries=[f'{p} trabaja en {s}.' for p,s in zip(people,dep)]
        tags=[f'{t} pertenece a {s}.' for t,s in zip(folders,dep)]
        r.shuffle(entries);r.shuffle(tags)
        add('relaciones','taller',f'{" ".join(entries+tags)} ¿A quién le entrego el legajo {folders[idx]}? Escribí solo su nombre.',people[idx])
        add('retención','rectificacion',f'La circular de {a} indicaba {x} cupos para {m}. La de {b} cambió la cantidad a {y}. {c} retiró la segunda circular y restableció la primera. Informá el dato vigente como JSON con autor y cupos.',obj(autor=a,cupos=x))
        pos=[f'Bandeja {j+2} contiene {t} con etiqueta R{r.randint(100,899)}.' for j,t in enumerate(r.sample([s for s in NOUNS if s!=m],7+i%6))]
        pos.insert([0,len(pos)//2,len(pos)][idx],f'Bandeja 20 contiene {m} con etiqueta {code}.')
        add('retención','etiqueta','Tomá solo la etiqueta del artículo «'+m+'». Omití todo lo demás.\n'+join(pos),code)
        give=min(x,y)//3
        assert (x-give)+(y+give)==x+y
        add('variables','cesion',f'{a} tiene {x} cromos y {b} tiene {y}. {a} le cede {give} a {b}. Registrá el saldo de cada persona en un objeto JSON con los nombres como claves.',obj(**{a:x-give,b:y+give}))
        add('variables','intercambio',f'La señal norte vale {x} y la señal sur {z}. Guardá norte en una copia. Pasá sur a norte. Sumá {give} a la copia y ponela en sur. Devolvé dos líneas, norte=valor y sur=valor.',f'norte={z}\nsur={x+give}')
        add('variables','deshacer',f'Un contador parte de {y}, suma {z}, resta {x} y duplica el resultado. Se deshacen las dos últimas operaciones. Indicá el valor final sin explicación.',y+z)
        den=3+i%7
        q,rem=divmod(x+y,den)
        assert q*den+rem==x+y
        add('aritmética','embalaje',f'Tengo lotes de {x} y {y} semillas. Los junto y lleno sobres de {den}. ¿Cuántos sobres completos y cuántas semillas quedan sueltas? Solo JSON numérico con sobres y sueltas.',obj(sobres=q,sueltas=rem))
        add('aritmética','perimetro',f'Un rectángulo mide {y} por {z} cm. Se bordea salvo una abertura de {give} cm. Escribí la operación con paréntesis y el resultado con unidad en una sola línea.',f'2 × ({y} + {z}) − {give} = {2*(y+z)-give} cm')
        add('aritmética','asientos',f'Una sala tiene {den} hileras de {x} butacas. Se retiran {give} butacas en cada hilera. Indicá solo cuántas quedan en total.',sum(x-give for _ in range(den)))
        ok=i%2==0
        add('lógica','credencial',f'El pase exige aval y firma. El expediente {code} tiene aval y {"tiene" if ok else "no tiene"} firma. Etiquetalo con EMITIR o ESPERAR, sin agregar texto.',"EMITIR" if ok else "ESPERAR")
        add('lógica','exclusion',f'Hay exactamente dos solistas entre {a}, {b} y {c}. {a} canta como solista, {b} {"también" if ok else "no"}. ¿Qué función cumple {c}? Elegí solo entre solista y coro.',"coro" if ok else "solista")
        add('lógica','implicacion',f'Si el indicador {code} parpadea, la consola emite un aviso. Se observó que {"el indicador parpadeó" if ok else "la consola emitió un aviso"}. ¿Se deduce necesariamente que {"hubo un aviso" if ok else "el indicador parpadeó"}? Justificá en una oración.',"Sí, el parpadeo implica un aviso." if ok else "No, el aviso podría tener otra causa.")
        pairs=list(zip((m,n,k,h),(x,y,z,w)))
        ranked=sorted(pairs,key=lambda p:p[1])
        cap=ranked[1][1]
        add('restricciones','umbral','Precios. '+', '.join(f'{p} {v}' for p,v in pairs)+f'. Excluí los de precio menor o igual a {cap}. Del más barato al más caro, escribí cada nombre en mayúsculas con una viñeta de guion por línea. Nada más.',join('- '+p.upper() for p,v in ranked if v>cap))
        stream=[m,n,m,k,h,n,h,k,m]
        r.shuffle(stream)
        add('restricciones','primeras','Eventos. '+' / '.join(stream)+'. Conservá la primera aparición de cada evento, omití el evento '+h+' y separá los restantes con una barra vertical sin espacios.', '|'.join(t for t in dict.fromkeys(stream) if t!=h))
        add('restricciones','columnas',f'Armá un CSV sin cercas con columnas persona,caja y dos filas ordenadas por número de caja de mayor a menor. Ignorá el registro tachado. {a} recibió {x}, {b} recibió {y}, {c} recibió {z} (tachado).','persona,caja\n'+join(f'{p},{v}' for v,p in sorted([(x,a),(y,b)],reverse=True)))
        singular,plural=AGREE[i].split('/')
        add('español','concordancia',f'Completá con el adjetivo «{singular}» en plural. Devolvé solo la frase completa. Las piezas son ___.',f'Las piezas son {plural}.')
        add('español','pronombres',f'{a} le prestó un {m} a {b}. Reescribí la oración sustituyendo los objetos directo e indirecto por pronombres. Conservá el sujeto.',f'{a} se lo prestó.')
        add('español','estilo',f'Convertí en pregunta directa la duda de {a} sobre dónde dejó {b} el {m}. Empezá con «¿Dónde dejó», colocá al sujeto antes del objeto e incluí ambos signos.',f'¿Dónde dejó {b} el {m}?')
        ops=list(OPS);r.shuffle(ops)
        chosen=list(OPS)[i%4]
        add('herramientas','decision',f'Operaciones permitidas ({", ".join(ops)}). Necesito {OPS[chosen][i//4]}. Indicá solo un objeto JSON con la clave operacion. No ejecutes nada.',obj(operacion=chosen))
        add('herramientas','ausencia',f'Solo disponés de las funciones pesar y contar. Necesito {"medir el peso de" if ok else "conocer el color de"} la pieza {code}. Contestá con una sola llamada textual funcion(codigo), sin comillas. Si ninguna sirve, usá SIN_FUNCION.',f'pesar({code})' if ok else 'SIN_FUNCION')
        add('síntesis','minuta',f'Notas breves. {b} tomó apuntes. Tema de trabajo: {m}. {a} coordina. Se revisaron {x} piezas. Hubo una pausa de {w} minutos. {c} verificará las que faltan. Redactá tres líneas con las etiquetas Tema, Coordinación y Pendiente, cada una seguida de dos puntos y espacio. Incluí la acción completa en la última. Omití la pausa, la cifra y quien tomó notas.',f'Tema: {m}\nCoordinación: {a}\nPendiente: {c} verificará las que faltan.')
        turns=r.sample(NAMES,5+i%5)
        add('síntesis','rotacion','Organizá una rotación circular. Cada persona le pasa el turno a la siguiente y la última a la primera. Escribí todos los relevos en el orden dado como «origen → destino», sin comillas ni introducción, uno por línea. Participan '+', '.join(turns)+'.',join(f'{p} → {q}' for p,q in zip(turns,turns[1:]+turns[:1])))
        count=10+i%9
        work=r.sample(NOUNS,count)
        cards=[f'### {t.capitalize()}\nCódigo: {code}\nRevisión: {a}' for t in work]
        add('completitud','catalogo',f'Prepará {count} tarjetas Markdown para el catálogo {code}. Cada tarjeta tiene tres líneas. Título de nivel 3 con el artículo en inicial mayúscula, luego «Código: {code}» y «Revisión: {a}». Separá tarjetas por una línea vacía. No agregues ningún otro texto. Artículos en orden: '+', '.join(work)+'.','\n\n'.join(cards))
        data=list(zip(r.sample(NAMES,8+i%8),r.sample(range(105,276),8+i%8)))
        add('completitud','reparto','Para cada pareja persona/número armá una oración «Entregar a PERSONA el paquete NÚMERO en recepción.» usando los valores de la pareja. Respetá el orden, una oración por renglón sin encabezado. '+', '.join(f'{p}/{v}' for p,v in data),join(f'Entregar a {p} el paquete {v} en recepción.' for p,v in data))
        if i>=6:continue
        # Internal validation has its own eight problem families.
        t=datetime.datetime(2025,3,1,7+i,20)
        add('aritmética','reloj',f'Un taller comienza a las {t:%H:%M} y dura {x} minutos. Indicá la hora de salida en formato HH:MM.',(t+datetime.timedelta(minutes=x)).strftime('%H:%M'),True)
        add('variables','espejo',f'La ventana A muestra {x} y B siempre muestra el doble de A. Cambio A por {y}. ¿Cuánto muestra B ahora? Escribí la cifra.',2*y,True)
        add('lógica','paridad',f'En el sorteo {code}, gana una ficha si su número es par. Calificá la ficha {w} con GANA o PIERDE.',"GANA" if w%2==0 else "PIERDE",True)
        add('herramientas','ambiguedad',f'La acción enviar exige objeto y destinatario. Pedido recibido: enviar {m}. ¿Qué campo falta? Contestá únicamente con el nombre del campo.',"destinatario",True)
        add('español','negacion',f'Pasá a negativo sin cambiar el tiempo verbal: «{a} usa el {m}.». Entregá solo la nueva oración.',f'{a} no usa el {m}.',True)
        add('relaciones','prestamo',f'{a} le regaló el {m} a {b} y {b} se lo prestó a {c} por un mes. Escribí solo el nombre del propietario actual.',b,True)
        add('retención','llaves',f'Un manojo con llave triangular abre el portón {x}. La llave oval abre el portón {z}. El encargado cambió la cerradura triangular por una de forma circular. En un JSON escribí los números de portón con las claves circular y oval.',obj(circular=x,oval=z),True)
        add('completitud','acrostico',f'Generá el abecedario desde A hasta {chr(76+i)} inclusive sin Ñ. Cada letra lleva el sufijo -{code} y va en un renglón nuevo, sin viñetas.',join(f'{chr(j)}-{code}' for j in range(65,77+i)),True)
    r.shuffle(rows)
    return {k:[v for s,v in rows if s==k] for k in ('train','valid')}

def create():
    DATA.mkdir(exist_ok=True)
    samples=generate()
    assert len(samples['train'])==384 and len(samples['valid'])==48
    assert len({item['messages'][0]['content'] for group in samples.values() for item in group})==432
    assert not {r['family'] for r in samples['train']}&{r['family'] for r in samples['valid']}
    report=dict(seed=SEED,version='4.1',splits={})
    for key,items in samples.items():
        for e in items:
            u,a=e['messages']
            assert u['role']=='user' and a['role']=='assistant'
            assert all(s['content'].strip()==s['content'] and '<|' not in s['content'] for s in [u,a])
            if a['content'].startswith('{'): assert isinstance(json.loads(a['content']),dict)
        f=DATA/f'{key}.jsonl'
        raw=''.join(json.dumps(row,ensure_ascii=False)+'\n' for row in items).encode()
        if f.exists(): assert f.read_bytes()==raw
        else:f.write_bytes(raw)
        report['splits'][key]=dict(n=len(items),sha256=sha(f),areas=Counter(r['area'] for r in items),families=Counter(r['family'] for r in items))
    dump(DATA/'manifest.json',report)
    print(report)
if __name__=='__main__':create()

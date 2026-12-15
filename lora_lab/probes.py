"""Additional S4 control diagnostics. Always development data. Never a post-freeze test."""
from evaluate_local import RESULTS, HERE, extra, check, sha, read, save, sys

def suite():
    items=[]
    def add(group,prompt,target,fmt="text"):
        if fmt=="text": target=[target]
        items.append(dict(id=f"P{len(items)+1:02d}",group=group,prompt=prompt,expected=target,fmt=fmt))
    def one(g,p,x): add(g,p+" Respondé únicamente con la palabra o el número pedido.",x)
    g="comprensión"
    one(g,"En la taquilla, el abono cubría el tren pero excluía el ferry. El viaje combinaba ambas rutas. ¿Qué transporte requería un pago aparte?","ferry")
    one(g,"Rita dejó la carpeta porque se había roto la correa de la bicicleta. Reparó esta última en casa. ¿Qué vehículo arregló?","bicicleta")
    one(g,"La feria estaba prevista en la plaza. Si llovía, se trasladaría al hangar. Llovió toda la tarde y se aplicó el plan acordado. ¿En qué lugar ocurrió la feria?","hangar")
    one(g,"La revista dejó de salir en papel, pero su edición digital continuó. ¿Cuál edición seguía publicándose?","digital")
    g="retención"
    for k,question,y in [(0,"¿Qué club reservó la pista de arcilla?","Mistral"),(7,"¿Qué pista usa el club Mistral?","arcilla"),(19,"¿Qué día se entrena en arcilla?","jueves"),(37,"¿Qué club viaja desde Greda?","Mistral")]:
        parts=[f"El club Duna{i+11} viaja desde Laguna{i+31} y usa césped los martes." for i in range(37)]
        parts.insert(k,"Mistral viaja desde Greda y reservó la pista de arcilla para entrenar los jueves.")
        one(g,' '.join(parts)+' '+question,y)
    g="restricciones"
    add(g,"Cartel del festival. Orden original de actos Sol, Bruma, Tiza, Luz, Cobre. Cancelaron Bruma y Luz. Los restantes salen del último al primero. Escribí solo los nombres en orden de salida, separados por comas.",["Cobre","Tiza","Sol"],'csv')
    add(g,"Tres rótulos, en orden de lectura, son AMARILLO, VERDE, AZUL. Ignorá el del centro, poné el más corto arriba y pasá ambos a minúsculas. Dos líneas sin símbolos.",["azul","amarillo"],'lines')
    add(g,"Artículos con peso en gramos. Mapa 6, sobre 8, guía 13, cinta 5, sello 4. Conservá solo los de menos de 8 gramos y descartá la cinta. Escribí una viñeta Markdown con guion por nombre, en orden alfabético y en minúsculas. Nada más.",["mapa","sello"],"md")
    add(g,"Emití exclusivamente un objeto JSON. Los modelos de serie A fueron descontinuados. El más barato del resto gana. A9 cuesta 3, V2 cuesta 8 y C8 cuesta 6. Incluí solo modelo como texto y costo como número.",{"modelo":"C8","costo":6},"json")
    g="lógica"
    one(g,"De estos tres recipientes uno solo está vacío. El rojo y el azul tienen líquido. ¿Qué color tiene el vacío si el tercero es negro?","negro")
    one(g,"Un vale solo puede canjearse si tiene sello. Este vale no tiene sello. ¿Es posible canjearlo? Elegí sí o no.","no")
    one(g,"Se conserva una sola foto por turno. Ya hay una de la mañana y otra de la noche. Mara cubre el turno que falta entre mañana, tarde y noche. ¿Cuál es?","tarde")
    one(g,"Todas las naves de la serie C tienen radar. La nave Delta pertenece a la serie C. ¿Qué equipo tiene con certeza?","radar")
    g="cantidades"
    one(g,"Una obra empieza a las 17 y dura 135 minutos. ¿A qué hora termina, en minutos desde las 17 si se agrega un intervalo de 12 minutos a esa duración?","147")
    one(g,"Anotá 42 en el casillero ámbar. Copiá su mitad en índigo y después borrá ámbar. ¿Qué número queda en índigo?","21")
    one(g,"Cuatro ciclistas pagan cada uno una entrada de 9 pesos. Entre todos reciben un descuento único de 7 pesos. ¿Cuál es el total pagado en pesos?","29")
    one(g,"Una olla rinde 18 porciones, se sirven 5 y se agregan otras 6. ¿Cuántas quedan?","19")
    g="español"
    one(g,"En la oración «Los álamos crecieron», ¿cuál es el sustantivo? Mantené sus tildes y sus minúsculas.","álamos")
    one(g,"¿Qué palabra completa «Ayer ellos ... temprano» si usás llegar en pretérito perfecto simple?","llegaron")
    one(g,"En «Me senté bajo la copa del árbol», ¿copa se relaciona con vegetación o bebida? Elegí una.","vegetación")
    one(g,"Escribí el femenino plural de «andaluz».","andaluzas")
    g="herramientas"
    for options,job,correct in [
        ("rotar, recortar, enfocar","dejar solamente el centro de la foto","recortar"),
        ("reservar, anular, listar","ver los turnos libres sin cambiar nada","listar"),
        ("traducir, medir, resumir","pasar una nota del francés al español","traducir"),
        ("archivar, recuperar, copiar","restaurar un documento de la papelera","recuperar")]:
        one(g,f"Funciones permitidas ({options}). Para {job}, ¿qué función corresponde? Elegí una sin ejecutarla.",correct)
    g="completitud"
    for start,end,phrase in [(7,10,"Acceso habilitado para el grupo"),(41,49,"Lugar reservado para el equipo"),(220,239,"El escenario está preparado para el elenco"),(601,636,"La mesa del fondo corresponde al grupo")]:
        add(g,f'Necesito carteles independientes para imprimir. Generá uno por cada número entero desde {start} hasta {end} inclusive. Usá el texto «{phrase} X.» sustituyendo X por el número, en orden ascendente. Solo los carteles completos, uno por línea, sin abreviar ni agregar comentarios.',[f"{phrase} {n}." for n in range(start,end+1)],'lines')
    assert len(items)==32 and len({x['prompt'] for x in items})==32
    return items

def collect(v):
    p=HERE/'probes.json'
    assert read(p)==suite()
    out=RESULTS/f'probes-{v}.json'
    cfg=dict(**check(v),probes=sha(p))
    if out.exists():
        assert read(out)['config']==cfg
        return
    data=extra(v,suite(),'probes')
    save(out,dict(config=cfg,**data))
    print(v,data['summary']['strict'],data['summary']['coverage'],data['summary']['sustained'])

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    if not (HERE/'probes.json').exists():save(HERE/'probes.json',suite())
    for v in sys.argv[1:]:collect(v)

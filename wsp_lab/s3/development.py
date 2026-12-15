"""All prompts are self contained. No generated expectations reach inference."""
from runtime import H,save
def dev():
    rows=[]
    def add(group,prompt,expected,fmt="text",**extra):
        rows.append(dict(id=f"D{len(rows)+1:02}",group=group,prompt=prompt,expected=expected,fmt=fmt,**extra))
    for length in [8,54]:
        for slot in [0,length//2,length]:
            filler=[f"Acta {i+1}: se revisó el registro del local {32+i} y quedó sin novedades." for i in range(length)]
            filler.insert(slot,"El código de entrega del depósito central es NIVAL.")
            add("retención","\n".join(filler)+"\n¿Cuál es el código de entrega del depósito central? Escribí solo el código.",["NIVAL"],position=slot,fillers=length)
    for q,x in [
        ("El cofre de Ada tiene 17 monedas. Ella entrega 6 a Raúl. ¿Cuántas conserva Ada?",11),
        ("La caja roja tiene 5 fichas y la verde 8. Se pasan dos de la verde a la roja. ¿Cuántas quedan en la verde?",6),
        ("El valor inicial de k es 9. Se duplica, y del resultado se restan 4. ¿Cuál es el nuevo valor de k?",14),
        ("De 40 asientos, 13 están ocupados. Si entran 5 personas más, ¿cuántos asientos libres quedan?",22),
        ("Si un cuaderno vale 7 y compro tres pagando con 30, ¿cuánto vuelto recibo?",9),
        ("El contador A empieza en 12, B en 7. B suma 3. A resta el valor actual de B. ¿Cuánto marca A?",2)]:
        add("variables",q+" Contestá únicamente con el entero.",[str(x)])
    for q,x in [
        ("Inés vigila el acceso rojo y Luz el azul. Hoy intercambian puestos. ¿Quién está en el rojo?","Luz"),
        ("Rosa no es la encargada. Solo ella y Eva pueden serlo y hay una encargada. ¿Quién es?","Eva"),
        ("El informe de Nilo se envía después del de Vera pero antes del de Max. ¿Quién envía primero?","Vera"),
        ("El traslado de marzo fue reprogramado para mayo. El de junio sigue igual. ¿En qué mes será el traslado reprogramado?","mayo"),
        ("Uno de los dos trenes paró. El verde siguió de largo. ¿Cuál paró, verde o gris?","gris"),
        ("Los turnos se cubren en orden: Elisa, Pedro, Celia. Pedro falta y se omite su turno. ¿Quién sigue a Elisa?","Celia")]:
        add("relaciones",q+" Una palabra, sin punto ni explicaciones.",[x])
    for q,ans in [
        ("En la lista sal, mar, cal, sol, quitá mar y sol. Conservá el orden y pasá a mayúsculas.",["SAL","CAL"]),
        ("Ordená ascendentemente 14, 8, 21, 6. Omití el menor y el mayor.",["8","14"]),
        ("De azul, verde, rojo, negro elegí los que no terminan en o. Mantené el orden.",["azul","verde"]),
        ("De 4, 15, 6, 9, 8, elegí los impares y devolvelos en orden inverso al original.",["9","15"]),
        ("Leé las palabras PAN, RÍO, LUZ, SOL. Tomá la tercera y la segunda en ese orden y pasalas a minúsculas.",["luz","río"]),
        ("Ordená Lima, París, Bogotá alfabéticamente. Devolvé solo las dos primeras ciudades.",["Bogotá","Lima"])]:
        add("restricciones",q+" Escribí una única línea con los resultados separados por coma, sin otras palabras.",ans,"csv")
    for q,fields in [
        ("Turno tarde. Encargada Alicia, sala Coral, color del cartel gris. Se abre el lunes.",{"persona":"Alicia","sala":"Coral","día":"lunes"}),
        ("Factura en papel beige. Proveedor Pinar. Importe 85. El pago sigue pendiente.",{"proveedor":"Pinar","importe":85,"estado":"pendiente"}),
        ("Sale un camión blanco desde Rafaela hacia Paraná con 12 bultos.",{"origen":"Rafaela","destino":"Paraná","bultos":12}),
        ("El taller de cerámica del sábado, con folletos verdes, pasa al martes en el museo.",{"taller":"cerámica","día":"martes","lugar":"museo"}),
        ("Antes se usaba A1. Desde hoy rige B4. La clave caduca en julio y pertenece a Pablo.",{"clave":"B4","vence":"julio","titular":"Pablo"}),
        ("Se revisaron 14 cajas. Hay 3 rotas y 11 sanas. La nota azul está firmada por Clara.",{"rotas":3,"sanas":11,"firma":"Clara"})]:
        add("síntesis",q+" Resumí los datos vigentes en un único objeto JSON. Solo estas claves: "+", ".join(fields)+". Cantidades como enteros. Sin Markdown ni comentarios.",fields,"json")
    for i,(n,fmt) in enumerate([(8,"lines"),(8,"md"),(14,"lines"),(14,"md"),(26,"lines"),(26,"md")]):
        parts=[f"Ficha {j+1:02d} | estante {j+41} | lote {317+j} | estado "+["listo","en pausa","en revisión"][j%3] for j in range(n)]
        rule="Usá una viñeta Markdown con guion y espacio por línea." if fmt=="md" else "Sin viñetas ni numeración adicional."
        add("completitud",f"Transcribí completas las {n} fichas en su orden original. Una ficha por línea. {rule} No agregues encabezados, comentarios ni un cierre. No omitas la última.\n"+"\n".join(parts),parts,fmt)
    return rows
if __name__=="__main__":
    assert len(dev())==36
    if not (H/"dev.json").exists():save(H/"dev.json",dev())

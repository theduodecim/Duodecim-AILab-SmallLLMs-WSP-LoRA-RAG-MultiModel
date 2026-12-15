"""Authored after freezing V18. Closed transfer tasks. Same investigator, no blind claim."""
from runtime import H,save
def independent():
    tasks=[]
    def task(group,prompt,answer,fmt="text"):
        tasks.append(dict(id=f"F{len(tasks)+1:02}",group=group,prompt=prompt,
                          expected=[answer] if type(answer)==str else answer,fmt=fmt))
    g="retención"
    task(g,"Parte radial. Último reporte válido del faro: bruma. La antena de la isla reporta viento. La boya sur no tiene batería. ¿Qué reportó el faro? Una palabra.","bruma")
    task(g,"En el diccionario de la expedición, azul significa cruzar, ámbar significa esperar y blanco significa volver. La radio acaba de decir «ámbar». Contestá con el infinitivo que corresponde.","esperar")
    task(g,"Bitácora del tren. Salió del andén 6 a las 9. En la segunda parada se incorporó la revisora Mara. Un pasajero dejó un violín cerca del vagón 5. El viaje terminó a las 11. ¿Qué instrumento quedó en el tren? Respondé sin artículo.","violín")
    blocks=[f"Minuto {j}: continúa el ensayo de sonidos con la pista {j+3}." for j in range(45)]
    blocks.insert(16,"El micrófono reservado para grabar el coro se llama Junco.")
    blocks.insert(41,"El micrófono reservado para grabar el bajo se llama Fresno.")
    task(g,"\n".join(blocks)+"\nEntregá los nombres de los micrófonos en el orden bajo, coro. Separalos con una coma y nada más.",["Fresno","Junco"],"csv")
    g="variables"
    task(g,"En una tanda se llenan 4 envases de 3 litros. Tras servir 5 litros en total, ¿cuántos litros quedan? Escribí solo la cifra.","7")
    task(g,"Se asigna a = 5. Luego b = a + 6. Al final se reemplaza a por 40. ¿Qué valor conserva b? Solo el número.","11")
    task(g,"Un reloj digital avanza 35 minutos a partir de las 10:50. Devolvé únicamente los dos dígitos de minutos que se ven al final.","25")
    task(g,"Partí de 36, dividí por seis, sumá cuatro y triplicá ese resultado. Entregá una sola cifra o número, sin pasos.","30")
    g="relaciones"
    task(g,"En el plano, la farmacia queda al norte del cine. ¿En qué dirección está el cine respecto de la farmacia? Una palabra en minúscula.","sur")
    task(g,"En un equipo hay una sola médica. Quien cura a los pacientes es la hermana de Luis, y Luis solo tiene una hermana, Mica. Escribí solo el nombre de la médica.","Mica")
    task(g,"Todos los robots de la serie K tienen ruedas. R7 carece de ruedas. ¿Puede ser de la serie K? Escribí sí o no, en minúscula.","no")
    task(g,"La contraseña es la palabra que funciona como verbo en «Las palomas vuelan alto». Devolvé solo esa palabra sin modificarla.","vuelan")
    g="restricciones"
    task(g,"Escribí los días hábiles que están estrictamente entre lunes y jueves, en minúsculas y separados por coma. No incluyas los extremos.",["martes","miércoles"],"csv")
    task(g,"Usá la palabra CABLE. Escribí solo la letra inicial y la final, en minúsculas y separadas por coma.",["c","e"],"csv")
    task(g,"Ruta: casa / puente / bosque / río. Volvé desde el río, sin nombrar el lugar de salida. Indicá las paradas del regreso separadas por coma.",["bosque","puente","casa"],"csv")
    task(g,"Extraé únicamente las extensiones diferentes de mapa.svg, foto.jpg y logo.svg. Sin puntos, en el orden de primera aparición. Separá por coma.",["svg","jpg"],"csv")
    g="síntesis"
    task(g,"Minuta de votación: cuatro personas a favor, dos en contra, ninguna abstención. Registrá el escrutinio en JSON, sin comentarios, con tres enteros en las claves si, no, abstenciones.",{"si":4,"no":2,"abstenciones":0},"json")
    task(g,"Convertí «FARO/rojo/03» en un objeto JSON sin Markdown. Las claves, en el orden de los componentes, son señal, tono y serie. Todo debe quedar como texto, incluido el cero inicial.",{"señal":"FARO","tono":"rojo","serie":"03"},"json")
    task(g,"El mensaje de Jo dice «Voy en bici». El de Leo dice «Llego a pie». Devolvé solo un mapa JSON de cada nombre al modo de viaje expresado como bici o pie.",{"Jo":"bici","Leo":"pie"},"json")
    task(g,"Control de calidad: lámpara encendida, ventilador apagado. Codificá el estado de cada artefacto en JSON con claves luz y aire. Encendido es true. No uses texto alrededor.",{"luz":True,"aire":False},"json")
    g="completitud"
    task(g,"Del uno al ocho, escribí los números en letras y minúsculas, uno por línea. Usá una lista Markdown con guion y espacio, sin título.","uno dos tres cuatro cinco seis siete ocho".split(),"md")
    task(g,"Convertí este índice en una lista de viñetas Markdown con guion y espacio: Apertura / Desarrollo / Pausa / Cierre. Una viñeta por elemento. No incluyas nada más.",["Apertura","Desarrollo","Pausa","Cierre"],"md")
    task(g,"Prepará una columna de turnos. Para cada hora entera desde las 08:00 hasta las 19:00 inclusive, escribí una línea en formato HH:00. Sin título ni viñetas.",[f"{x:02}:00" for x in range(8,20)],"lines")
    txt=[f"Se habilita la sala {i} para la actividad de lectura." for i in range(101,131)]
    task(g,"Expandí el aviso «Se habilita la sala N para la actividad de lectura.» para cada sala desde 101 hasta 130 inclusive. Sustituí N por el número. Escribí las treinta oraciones completas en orden ascendente, una por línea, sin título ni viñetas.",txt,"lines")
    return tasks
if __name__=="__main__":
    assert (H/"selection.json").is_file()
    rows=independent()
    assert len(rows)==24
    if not (H/"final.json").exists():save(H/"final.json",rows)

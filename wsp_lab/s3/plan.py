"""Write the protocol lock before modifying any new GGUF."""
from runtime import *
def norm(layers,name,factor):
    return [["norm",f"blk.{i}.{name}.weight",factor] for i in layers]
def carry(layers,factor):
    return [["carry",f"blk.{i}.shortconv.conv.weight",factor,1] for i in layers]
def preregister():
    trials=[
        ("Las seis transcripciones de V10 privilegian el último registro. Suavizar las consultas intermedias podría reducir el dominio de esa posición.",norm([5,8],"attn_q_norm",.88)),
        ("Las omisiones persisten con 8192 tokens. Elevar la contribución de valores en la atención tardía mediante la normalización previa podría rescatar referencias anteriores.",norm([10,12,14],"attn_norm",1.10)),
        ("El token de cierre observado es im_end. Atenuar moderadamente su fila compartida permite probar si el cierre compite con continuar. También modifica la entrada. No se prohíbe EOS.",[["row","<|im_end|>",.965]]),
        ("Las fichas consecutivas se resumen en una sola línea. Reducir la mezcla central de las dos últimas convoluciones y restaurar normas podría reducir interferencia del último registro.",carry([13,15],.78)),
        ("V10 mezcla consultas tardías atenuadas y convoluciones reforzadas. Recuperar las ganancias de consulta originales prueba si se diluye información de relaciones y cantidades.",norm([10,12,14],"attn_q_norm",1.0)),
        ("Los tres cálculos sin resolver exigen combinar operaciones. Reforzar selectivamente las once unidades de mayor contraste numérico del último MLP para comprobar su contribución.",[["numeric_ffn","blk.15.ffn_up.weight",1.20,11]]),
        ("El modelo comprime filas sin reproducir separadores. Un pequeño refuerzo de la fila compartida de salto de línea prueba la competencia entre estructura y cierre.",[["row","Ċ",1.065]]),
        ("La retención literal simple ya es perfecta. Aumentar el peso relativo del token vecino en los bloques convolucionales 6 y 7 podría preservar relaciones de varios términos.",carry([6,7],1.23)),
        ("La reducción del último MLP perjudicó la lógica en V11. Reforzar levemente los dos MLP previos al bloque final para medir selección de instrucciones y negaciones.",norm([12,13],"ffn_norm",1.06))
    ]
    lock=dict(control=["control","v10"],historical_floor=dict(total=43,math=1,logic=21,instruction=10,text=11),
       rejection="Descartar para promoción si falla cualquier criterio de score.eligible. Orden exploratorio score.ranking. Confirmar +10 pp de cobertura y sin más conflictos en el conjunto nuevo frente a V10. Si nadie cumple, congelar el mejor ensayo exploratorio frente a ambos controles sin promoverlo.",
       metric="Media por consigna de requisitos de contenido en orden. Cobertura de hechos sin orden, formato y exactitud estricta separados. Unidades explícitas y comparación exacta. Conflictos y extras observables, sin afirmar detección universal de alucinaciones.",
       final="Solo después del cierre. Mínimo 20 casos con formatos y escenarios diferentes. No modificar el ganador ni la rúbrica.",
       budget="Nueve pruebas. Décima solo si dos intervenciones disjuntas mejoran cobertura sin pérdida histórica frente a V10. Combinar las dos primeras admisibles por ranking.",
       inputs={p.name:sha(p) for p in [H/"dev.json",H/"score.py",H/"evaluate.py",H/"runtime.py",H/"environment.json",H/"plan.py",H/"dev-control.json",H/"dev-v10.json"]},
       trials={f"v{i}":dict(parent="v10",hypothesis=h,recipe=r) for i,(h,r) in enumerate(trials,13)})
    dst=H/"preregistered.json"
    if dst.exists(): assert read(dst)==lock
    else: save(dst,lock)
if __name__=="__main__":preregister()

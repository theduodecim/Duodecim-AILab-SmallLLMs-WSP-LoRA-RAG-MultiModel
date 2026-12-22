# Musical RAG v1.1 · diseño y diagnóstico de pérdidas

22 de diciembre de 2026 · [Protocolo previo](v11-protocolo.md) · [Código y reproducción](../experiments/v11/README.md) · [Resultados y decisión](v11-investigacion.md)

## Dónde se pierde la información

1. **Índice.** La tabla de fragmentos contiene 37.776 ventanas. Hay 740 textos con vector, una media de 51,05 ventanas por vector. El mayor reúne 2.907. Hay 37.568 ventanas cuyo grupo incluye más de una huella, 36.507 cuyo grupo incluye varios tempos y 35.532 cuyo grupo abarca distintas descripciones completas. La misma ventana puede contar en los tres diagnósticos. No se deduce de estos números que el vector compartido sea incorrecto.
2. **Representación.** El texto de embedding contiene instrumento, densidad binaria, tipo armónico y hasta dos marcas. De las 18.417 ventanas de guitarra, 8.647 contienen más de dos marcas. Se pierden para el coseno datos que siguen en SQLite. En v1 el ranking puede recuperar parte de la diferencia mediante criterios estructurados. Su contexto final contiene etiquetas de hasta tres obras sin las secuencias de intervalos, posiciones de ataques ni relaciones entre pistas.
3. **Consigna y contrato antiguo.** La estrategia C de Studio pide ocho índices sobre una escala. No hay campos para duraciones, acordes, silencios ni efectos. En el piloto v1, los dos pedidos remotos de melodía devolvieron exactamente la misma escalera de índices con y sin RAG. El perfil de efectos de Studio tampoco incluye vibrato ni tapping. Ahí la falta de variación ya se observa en la propuesta previa a la exportación.
4. **Motor de Studio.** En generator.mjs, compose elige la distribución rítmica, desplaza índices y puede imponer el ancla de metal, movimiento cercano, pedal, nota cromática final o segundas voces. En los dos riffs remotos anteriores D y E, 6 de 30 posiciones conservaron la altura que correspondía al índice del motivo repetido en esa posición, contando descansos como divergencia. En las dos melodías fueron 16 de 26. Son comparaciones con una expansión literal hipotética. El modelo había entregado ocho decisiones, no treinta. El motor contó 24 y 8 adaptaciones respectivamente. Los riffs pasaron de 6 y 7 alturas distintas propuestas a 8 realizadas, y ambas melodías de 8 a 9. Hay sustitución y ampliación, sin evidencia de simplificación universal.
5. **Nuevo camino experimental.** La respuesta JSON contiene cuatro cadenas. Cada celda decide ataque, silencio o prolongación, grado y un prefijo opcional. Se conserva la respuesta antes de parseMusic. Se normalizan espacios y símbolos R y H, se comprueban los ocho tiempos de corchea y la legalidad de los sostenimientos. Se traducen grados a alturas, q añade siete semitonos y d una tercera diatónica. La digitación minimiza extensión y desplazamiento entre posiciones posibles en seis cuerdas. Es una heurística local, sin optimización de mano ni garantía ergonómica. Si falla el contrato se conserva el fallo, sin recurrir al motor determinista.
6. **Salida.** El exportador experimental usa PyGuitarPro 0.11 directamente para representar efectos fuera del esquema del cliente. Sólo procesa eventos nuevos de la corrida privada y requiere --confirm. Se vuelve a leer el GP5 y se cotejan tiempos, duraciones, alturas simultáneas y marcas. Un segundo importador TuxGuitar verifica la voz principal, tempo, compás, posiciones, alturas, duraciones y las marcas p, l, r, v y t. No comprueba acentos. Coincidencia documental no garantiza interpretación auditiva ni que una técnica sea cómoda.

La comparación de arquitecturas conserva el mismo generador experimental para todas. El diagnóstico histórico del motor usa trazas previas y análisis de código. No se compara su puntuación contra la de v1.1 como si se hubiera cambiado un único factor.

## Diseño de la intervención

El punto de partida de [RAG de Lewis et al.](https://arxiv.org/abs/2005.11401) es separar recuperación y generación. Aquí la memoria es local y sólo se envían descriptores, sin entrenar un recuperador. Para mantener Hybrid en pausa se calcularon centroides de los vectores almacenados de guitarra con mayor coincidencia de etiquetas. Se ponderó 25 % coseno con ese centro y 75 % señal musical. Esta última suma 70 % cobertura, 15 % proximidad de tempo, 10 % métrica y 5 % longitud. Los cinco resultados deben proceder de obras y huellas distintas. El centro depende de etiquetas, no equivale a codificar libremente el pedido.

La separación entre descripción y realización de [FIGARO](https://arxiv.org/abs/2201.10936) motivó probar en C los promedios de cinco ventanas. Incluyen densidad acotada a ocho ataques por compás, silencios, pasos, saltos, simultaneidad, fracción de ritmos distintos, cambios de primera altura por compás, ajuste a una colección diatónica, ataques fuera del pulso y notas largas. Se adjuntan marcas comunes a dos o más ventanas. Los cambios de primera altura aproximan movimiento armónico, no identifican una progresión funcional. El ajuste diatónico no distingue modos relativos. El promedio elimina el orden de las secciones y puede mezclar estilos.

El [trabajo sobre representación métrica de Huang y Yang](https://arxiv.org/abs/2002.00212) motivó explicitar el compás y la posición. La rejilla adoptada limita semicorcheas, tresillos, frases que cruzan barras, cambios de métrica y articulaciones simultáneas. La dificultad del metal progresivo se plantea con acentos 3+3+2 en 4/4. El registro alto se fija en la consigna experimental. No se infiere que la biblioteca etiquete géneros. Sweep picking quedó fuera por ausencia de una marca fiable. Las terceras son una armonización en una pista, no un arreglo para dos instrumentos.

Siguiendo la idea de [aprendizaje con pocos ejemplos](https://arxiv.org/abs/2005.14165), D añade a C dos ejemplos inventados de medio compás con función, ritmo, melodía y armonía seleccionados según el perfil. A–G ya reciben un ejemplo de formato común, por lo cual D mide el incremento de dos ejemplos y H controla el primero. G usa la misma recuperación que D y una llamada previa conjunta para interpretar y elegir forma, gesto y contraste. No altera la recuperación. E puntúa las dos muestras D y X. F toma del ciclo de [Self-Refine](https://arxiv.org/abs/2303.17651) una ronda de revisión, aquí con crítica determinista de metas o variedad. El modelo sólo recibe su propio borrador nuevo. No hay una segunda selección que esconda deterioros.

## Cobertura antes de generar

| ID | Pedido abreviado | Metas de evaluación | Ventanas con todas las etiquetas |
|---|---|---|---:|
| 01 | Riff 150 BPM | Palm mute, quintas, pedal de Mi | 3.723 |
| 02 | Death melódico 172 | Trémolo, vibrato, movimiento conjunto | 20 |
| 03 | Progresivo 136 | Agrupación 3+3+2, silencios, quintas | 2.104 |
| 04 | Síncopa 128 | Contratiempo, silencios, palm mute | 222 |
| 05 | Solo 96 | Vibrato, notas largas, arco | 1.347 |
| 06 | Arpegio 104 | Let ring, saltos y resolución | 290 |
| 07 | Tapping 144 | Tapping, saltos y pedal | 153 |
| 08 | Terceras 112 | Doble voz en terceras, pasos, resolución | 1.819 |
| 09 | Contraste 148 | Palm mute, quintas, vibrato, retorno variado | 190 |
| 10 | Pregunta y respuesta 120 | Contratiempos, silencios y octava de extensión | 1.005 |

La columna de soporte mide las etiquetas de búsqueda declaradas en protocol.mjs, no todas las metas compositivas. Incluye ventanas solapadas entre tamaños. En 08 se buscó presencia de acordes, sin confirmar terceras. La recuperación por centroide cubrió en promedio 92,67 % de las etiquetas, la estructurada 99 % y la híbrida 99 %. En 02 sólo cuatro de cinco obras recuperadas combinaron ambas marcas. Los objetivos son parte del ranking. El resultado es un control interno de cobertura y carece de etiquetas de relevancia independientes. Una repetición local verificó la igualdad de los diez expedientes con arranque de 1.228 ms y entre 108 y 171 ms adicionales por caso. Se excluye ese trabajo compartido de la latencia remota.

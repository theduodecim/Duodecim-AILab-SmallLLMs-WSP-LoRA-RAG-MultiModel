# Musical RAG v1 · piloto del 22 de diciembre de 2026

[Uso y reproducción](../README.md) · Rama codex/musical-rag-v1. Asistencia durante inferencia. WSP V10 sigue como referencia general y Hybrid como candidato experimental congelado. Sin entrenamiento, cambios de pesos ni cambios en protocolos históricos.

## Inventario y lectura

Recorrido iterativo completo en Windows, sin seguir enlaces. 231 archivos, incluidos 26 accesos .lnk ignorados, seis RAR pendientes y 15 TXT de los que cuatro tienen indicios musicales. No se extrajeron archivos comprimidos externos. TuxGuitar pudo importar 158 archivos, distribuidos en 90 TG, 6 GP3, 14 GP4, 31 GP5, 10 GPX, 4 GP, 1 GTP y 2 MIDI. Cero rechazos del lector en esta biblioteca. SHA-256 dejó 155 contenidos distintos. Tres grupos candidatos entre formatos por igualdad de secuencias de alturas por pista y compás, pendientes de verificación. La huella de canción omite duración y no detecta todas las versiones.

Sobre contenidos únicos hubo 11.530 compases sin desplegar repeticiones, 492 pistas, 41 valores de artista no vacíos y 36 configuraciones de cuerdas importadas. Programas General MIDI y percusión sugieren 286 guitarras, 54 bajos, 54 baterías, 8 teclados y 90 otras pistas. La clasificación por título, nombre de archivo y presencia de artista sugiere 25 ejercicios, 61 canciones y 69 casos sin clasificar. Ninguna atribución personal confirmada. El informe privado desglosa BPM por compás, artistas, técnicas, afinaciones, duplicados y archivos pendientes.

Antes del índice se contrastó una muestra GP3, GP4 y GP5 con PyGuitarPro en un entorno separado. Coincidieron respectivamente 2/7/6 pistas, 110/57/195 compases y 1475/1143/10422 notas. Se comprobó lectura representativa de TG, GTP, GPX, GP y MIDI con TuxGuitar. En una segunda pasada PyGuitarPro leyó 50 de 51 GP3–5. Hubo una GPException en GP5. En los 50 coincidieron cantidades de pistas, compases y notas y afinaciones. El tempo global coincidió con el primer compás importado en 49. Queda revisar la discrepancia y validar efectos, voces y duraciones nota por nota. Se eligió TuxGuitar por cobertura y compatibilidad con la exportación actual.

## Extracción e índice

MusicalReader conserva el resultado del importador en SQLite con posiciones y duraciones en ticks, voces, silencios, cuerdas, trastes, cejilla, articulaciones, nombres de acordes, marcas, repeticiones, métrica y tempo por compás. MIDI puede contener digitaciones y afinaciones asignadas por el importador. La implementación cubre los dialectos encontrados, incluidos TG 1.5 y contenedor ZIP, GTP 2 y GP moderno. No se validaron otros dialectos ni cambios de tempo dentro del compás.

El análisis separa marcas del lector de heurísticas. Hammer y pull-off comparten bandera. Síncopa se aproxima por ataques desplazados que cruzan un pulso de negra. Se usan intervalos de las voces graves, quintas simultáneas, movimiento de cuerdas y direcciones de púa. Dificultad, armonía, alternancia y posibles arpegios son estimaciones. No hay evidencia fiable de sweep picking. Un archivo de texto sólo se cataloga. Los recuentos de técnicas incluyen ventanas de varios tamaños y no son conteos de ejecución.

Cortes por marcadores, cambio de compás o tempo y entradas tras compases vacíos. Ventanas completas sin solapamiento dentro de cada tamaño, vinculadas por obra, pista, rango y pistas simultáneas. Quedan fuera colas cortas, silencios completos y obras de un solo compás. 21.312 ventanas de dos, 10.206 de cuatro, 4.580 de ocho y 1.678 de dieciséis. Total de 37.776 con vector compartido por 740 textos abstractos distintos. El índice conserva más información que la usada en el embedding. Se comprobó cancelación del worker y actualización sin cambios con cero vectores pendientes. Altas, modificaciones y bajas se comprobaron en un árbol temporal de TXT. No se editaron originales para probarlas.

## Recuperación

8092 estaba libre. El servicio habitual de Studio alterna texto y embeddings en 8091. Para la memoria se usó next_lab/launch.py con Hybrid en 8092, --embeddings --pooling mean. Se verificaron 1024 componentes y coseno del módulo MCP. El endpoint /props no indicó pooling. En servidores preexistentes hay que revisar ese parámetro al arrancarlos. Se evita mantener dos modelos en GPU. Una recuperación sin caché con vuelta a Hybrid texto tardó 6833 ms. V10 completó una prueba con vector y 81 tokens locales del bloque musical.

Se eligió provisionalmente 30 % coseno y 70 % música. Las pistas explícitas de la consulta pesan 62 % del componente musical cuando existen. El resto promedia criterios disponibles. Se limita a una ventana por obra y se descartan descripciones o huellas repetidas. En seis consultas, la fracción media de indicios pedidos presentes en los tres resultados, ponderada por instrumento correcto, fue 1,00 con pesos semánticos 0, 0,3 y 0,6 y 0,78 con 1. Es una medida circular basada en las mismas reglas, sin evaluación independiente de pertinencia. Falta calibrar cada criterio y evaluar consultas negativas, diversidad y corpus mayores. Se recorre el índice completo en CPU.

## Comparación A–E

Dos consignas de musical-compare.mjs, riff pesado con palm mute y silencios sincopados y melodía cromática ascendente con vibrato. Cuatro compases de 4/4 a 160 BPM, siete cuerdas en Si, estrategia C del generador, semilla 2026 para motor local y arreglo. El proveedor remoto no recibe semilla. Tavily excluido. El primer arranque de texto tras embeddings falló. Se verificó el inicio aislado y se repitió con una pausa y vectores de consulta precalculados. Las latencias incluyen validación y, con RAG, control de similitud. Excluyen precálculo, inicio del motor y exportación. RAM y VRAM son muestras de uso global tras cada resultado, en MiB, sin medir picos.

| Variante | Total ms riff / melodía | Generación ms | RAM | VRAM |
|---|---:|---:|---:|---:|
| A Hybrid | 519 / 175 | 512 / 173 | 14223 / 14239 | 1798 / 1800 |
| B Hybrid + RAG | 2215 / 2193 | 235 / 405 | 14267 / 14269 | 1803 / 1802 |
| C Hybrid + RAG + interpretación y plan | 2513 / 2596 | 261 / 267 | 14245 / 14245 | 1801 / 1787 |
| D DeepSeek-V4-Flash | 4812 / 2595 | 4810 / 2595 | 13531 / 13585 | 1425 / 1432 |
| E DeepSeek-V4-Flash + RAG | 9647 / 31151 | 7984 / 28621 | 13608 / 13780 | 1433 / 1465 |

Las diez propuestas finales superaron el esquema JSON y las restricciones de afinación, métrica, duración y cantidad de compases. Diez GP5 exportados y releídos por TuxGuitar. En todos los riffs hubo cuatro compases distintos, dos ritmos, cuatro silencios y 26 notas con palm mute. Las melodías tuvieron tres compases distintos y dos ritmos. Los saltos entre trastes mayores de cuatro fueron seis y tres respectivamente, una aproximación limitada a tocabilidad. No se verificó el cumplimiento expresivo del vibrato. La búsqueda de secuencias exactas de ocho ataques por alturas dio cero en todos los casos. Omite transposiciones, variaciones y semejanzas rítmicas. No demuestra originalidad.

La comparación de compases serializados dio igualdad de A, B y C para ambas consignas. El plan eligió pedal y rise dos veces. El riff remoto cambió entre D y E, con posible variación del proveedor. La melodía fue idéntica en las cinco variantes. No se demostró ventaja musical. La escucha y valoración de coherencia, ritmo, estructura, variedad, originalidad, ejecución y cumplimiento quedan abiertas. Próximo experimento propuesto con escucha ciega, más semillas, un conjunto independiente y medición separada de decisiones del modelo y del arreglo determinista.

## Verificación

Build de TypeScript y Vite correcto. npm test dio 33 aprobadas, 3 omitidas y cero fallos. Prueba de Edge con perfil temporal, catálogo, búsqueda por técnica, recuperación semántica y vuelta a Home. Se observó una espera agotada al abrir el informe durante el inicio. Tras independizar la lectura del bloqueo de generación pasó la repetición. Pendientes la prueba nativa del selector, Tavily real junto con RAG y validación subjetiva. No se ejecutaron benchmarks históricos.

## Reorganización local · 22 de diciembre de 2026

El módulo se trasladó a RAG/ y Studio pasó a consumir RAG/private/library.sqlite. Se copiaron 96 archivos desde el directorio de datos anterior y se cotejaron sus SHA-256 antes y después de probar Studio. SQLite devolvió ok en integrity_check, con 155 contenidos, 740 vectores y 37.776 ventanas cubiertas. Se conservó el respaldo original. Los manifiestos históricos reflejan las rutas del momento de la exportación. No se reconstruyó el índice ni se repitió el piloto.

La compilación inicial de la pestaña externa necesitó resolver React desde Studio y configurar JSX automático para Vite. Tras el ajuste pasaron el build, 33 pruebas de npm con tres omisiones y la prueba en Edge de catálogo, recuperación semántica y vuelta a Home. Se verificó que Git excluye los datos privados. El ejecutable nativo no se volvió a probar.

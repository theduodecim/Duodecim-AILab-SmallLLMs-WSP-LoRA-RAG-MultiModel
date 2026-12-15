# Duodecim · Sesión 3 · Retención y completitud

14 de diciembre de 2026 · GTX 1660 Ti de 6 GiB · llama.cpp b12977, 1579b0254 · CUDA · Python 3.12.14

**Se mantiene V10.** Ninguna de las nueve intervenciones mejoró la cobertura media de las 36 tareas adicionales. Dos recuperaron un acierto de español en las 100 históricas y perdieron contenido en la batería nueva. La prueba posterior al cierre tampoco distingue a V18 de V10. Se detuvo esta línea de escalados.

[Panel interactivo](wsp_lab/s3/index.html) · [CSV](wsp_lab/s3/ranking.csv) · [Registro por ensayo](wsp_lab/s3/PROGRESS.md) · [Método](wsp_lab/s3/METHOD.md) · [Reglas y recetas previas](wsp_lab/s3/preregistered.json) · [Métricas por caso](wsp_lab/s3/metrics.json)

## Qué cambió en el modelo

Cada ensayo parte de V10 y aplica una sola hipótesis local. Los factores especificados se calculan sobre los tensores de V0. Se conservaron V0 y V1–V12. Los once GGUF evaluados tienen 229.312.224 bytes, 354.483.968 parámetros y la misma arquitectura y cuantización Q4_K_M. La [auditoría](wsp_lab/s3/audit.json) recuperó el SHA-256 de V0 en memoria al restaurar los intervalos de cada manifiesto. No se entrenó, descargó ni reemplazó ningún modelo.

El control histórico se repitió con lab.py y el servidor HTTP para todos. V0 y V10 obtuvieron 34 y 42 aciertos. La sesión 2 con CLI registró 35 y 43. El cambio de ejecutable impide atribuir la diferencia a los pesos. Para promocionar se conservaron los mínimos anteriores de 43/100 y 1/30, 21/30, 10/20, 11/20 por categoría. El desarrollo adicional exigía ganar 10 puntos porcentuales de cobertura frente a V10, aumentar la conservación factual, mantener aciertos semánticos y evitar conflictos adicionales. Se exigía también velocidad suficiente y confirmación posterior. Los conjuntos históricos de validación quedaron fuera de la selección.

## Resultados intrínsecos

Todos los modelos acertaron 1/30 en matemática y 21/30 en lógica. V0 acertó 5/20 en instrucciones y 7/20 en español. V10 y las nueve variantes acertaron 10/20 en instrucciones. La columna ES da aciertos sobre 20. Las columnas siguientes evalúan las 36 tareas adicionales. La cobertura exige orden cuando corresponde. El acierto estricto exige además formato y parada normal. Conflictos cuenta consignas con sustituciones incompatibles detectadas. El rendimiento es la media y desviación de cinco repeticiones sintéticas.

| Modelo | Intervención | Hist. /100 | ES | Estricto /36 | Cobertura | Conflictos | tg256 en tok/s |
|---|---|---:|---:|---:|---:|---:|---:|
| V0 | Original | 34 | 7 | 6 | 31,48 % | 13 | 401,18 ± 6,99 |
| **V10** | Referencia | **42** | **10** | **11** | **46,30 %** | **9** | **425,68 ± 2,93** |
| V13 | Consultas 5 y 8 ×0,88 | 42 | 10 | 10 | 42,59 % | 9 | 416,18 ± 25,86 |
| V14 | Norma previa a atención 10, 12 y 14 ×1,10 | 43 | 11 | 11 | 42,59 % | 11 | 402,67 ± 10,30 |
| V15 | Fila compartida de cierre ×0,965 | 42 | 10 | 10 | 43,52 % | 10 | 419,66 ± 5,72 |
| V16 | Coeficiente central de convoluciones 13 y 15 ×0,78 y renormalización | 41 | 9 | 10 | 46,30 % | 9 | 412,29 ± 24,77 |
| V17 | Consultas originales en 10, 12 y 14 | 42 | 10 | 10 | 43,52 % | 11 | 425,08 ± 13,70 |
| V18 | Once canales de contraste numérico en MLP 15 ×1,20 | 42 | 10 | 11 | 46,30 % | 9 | 426,27 ± 2,51 |
| V19 | Fila de salto de línea ×1,065 | 43 | 11 | 10 | 43,52 % | 10 | 425,76 ± 4,06 |
| V20 | Coeficiente central de convoluciones 6 y 7 ×1,23 y renormalización | 41 | 9 | 10 | 42,59 % | 10 | 425,59 ± 1,51 |
| V21 | Norma de MLP 12 y 13 ×1,06 | 41 | 9 | 10 | 42,59 % | 10 | 428,09 ± 3,14 |

**Dónde falla V10.** Resolvió las seis búsquedas de una misma clave entre distractores al inicio, medio y final, con entradas de 202 o 1.122 tokens. Acertó estrictamente 0/6 en variables, 2/6 en relaciones, 0/6 en restricciones, 3/6 en síntesis y 0/6 en transcripción completa. Las seis búsquedas comparten estructura. No demuestran memoria general. V10 conservó el 49,07 % de los hechos sin exigir posición, acertó 15/36 semánticamente y 21/36 en formato. V0 alcanzó 34,26 %, 10/36 y 15/36. La desviación muestral de cobertura entre consignas fue 48,65 puntos en V10 y 45,74 en V0. V10 ganó cinco casos estrictos frente a V0 sin perder ninguno.

**Intercambios.** V14 y V19 ganaron dev-text-19 y perdieron 3,70 y 2,78 puntos porcentuales de cobertura respectivamente. V16 mejoró en D10 pero perdió D17 y dev-text-03. Pasó de 50 % a 66,67 % de cobertura de variables a costa de bajar de 50 % a 33,33 % en relaciones. V15 afecta tanto a la entrada como a la salida por compartir la matriz. Atenuar el token de cierre tampoco completó las transcripciones. Ningún ensayo ganó un caso estricto nuevo frente a V10. La décima combinación solo procedía si dos cambios disjuntos aumentaban la cobertura sin perder aciertos históricos. Ninguno cumplió.

**Velocidad.** En pp512, V0, V10 y V18 procesaron 3.372,55, 3.477,51 y 3.540,02 tok/s respectivamente. Todas las medias de tg256 superaron 200 tok/s. Ninguna respuesta estrictamente correcta de las baterías nuevas alcanzó 256 tokens. Queda sin demostrar el objetivo sostenido en tareas largas correctas. La diferencia de tg256 entre V10 y V18 es menor que la dispersión observada. Los registros individuales separan prefill, decodificación, latencia de pared y lecturas de VRAM.

## Confirmación después del cierre

En [a5e92b9](wsp_lab/s3/selection.json) quedó congelada V18, únicamente como comparación exploratoria. Cambia 20.605 coeficientes efectivos respecto de V0, el 0,0058127 %. Empató con V10 en cobertura y resultados por caso de desarrollo. A continuación el mismo investigador preparó [24 tareas nuevas](wsp_lab/s3/final.json), cuatro por grupo, registradas en af25154. No hubo un autor independiente ni ajustes posteriores. El conjunto ya se considera conocido.

| Modelo | Estricto | Semántico | Formato | Cobertura | Hechos | Conflictos |
|---|---:|---:|---:|---:|---:|---:|
| V0 | 1/24 | 3/24 | 5/24 | 14,24 % | 14,24 % | 7 |
| V10 | 1/24 | 4/24 | 7/24 | 18,40 % | 21,18 % | 5 |
| V18 | 1/24 | 4/24 | 7/24 | 18,40 % | 21,18 % | 5 |

Solo F03 fue estrictamente correcta en los tres. La diferencia pareada de cobertura V18 menos V10 fue 0,00 ± 0,00 puntos, sin ganancias ni pérdidas. Frente a V0 fue +4,17 ± 20,41 puntos y procedió de F08. La dispersión describe las diferencias entre tareas. Esta muestra pequeña con familias relacionadas no establece generalización. [Comparación](wsp_lab/s3/confirmation.json) · [V0](wsp_lab/s3/final-control.json) · [V10](wsp_lab/s3/final-v10.json) · [V18](wsp_lab/s3/final-v18.json)

## Por qué se cierra el documento

Se reprodujo el tipo de fallo de los 40 tokens históricos con dos entradas sintéticas, sin intentar igualar esa cifra. Se tomó la configuración de documento del agente y se inspeccionó la salida anterior al renderizado. En 2.048 tokens con temperatura cero y límite 1.100 se obtuvieron estas longitudes.

| Modelo y caso | Texto libre | Estructura solicitada | JSON restringido |
|---|---:|---:|---:|
| V0 guía | 215 | 537, falla JSON | 38 |
| V10 guía | 311 | 338, falla JSON | 86 |
| V0 notas | 79 | 115, falla JSON | 88 |
| V10 notas | 79 | 102, tipo incorrecto | 79 |

En las notas, los mismos 79 tokens de V10 contienen información muy distinta. El texto libre conserva dos definiciones, Norte 18, Sur 27, el flujo Recibir → Pesar → Guardar y dos recomendaciones. Presenta las filas en una sola línea. Con el esquema JSON produce una cadena con ejemplos de formato como «A | B | C» y omite los datos. En la guía restringida solo desarrolla el objetivo. Son observaciones cualitativas. La [rúbrica](wsp_lab/s3/METHOD.md) queda pendiente de revisión humana y no se asignó puntaje de calidad a las dos tareas abiertas.

Con JSON restringido, las doce comparaciones nativas contra el chat reprodujeron la salida exacta con la plantilla Jinja. El último token fue 7, im_end, con parada EOS y sin truncamiento. En V10 quedaban 1.853 y 1.793 tokens antes de generar. Elevar el límite de 256 a 1.100 o la ventana de 2.048 a 4.096 y 8.192 conservó las respuestas deterministas. Con temperatura 0,3 V10 produjo 81 y 85 tokens sin resolver el problema. La evidencia apunta a un cierre temprano con contenido incompleto dentro del esquema. No aísla una causa neuronal única.

V10 con JSON a 2.048 procesó las entradas a 2.552,76 y 3.079,30 tok/s, generó a 257,29 y 205,17 tok/s y tardó 458 y 509 ms de pared. La VRAM global con el servidor cargado fue de 1.561, 1.598 y 1.784 MiB para las tres ventanas. Son lecturas puntuales. [V0](wsp_lab/s3/docs-control-2048.json) · [V10](wsp_lab/s3/docs-v10-2048.json) · [4.096](wsp_lab/s3/docs-v10-4096.json) · [8.192](wsp_lab/s3/docs-v10-8192.json)

## Contexto asistido con V10

Después del cierre se conservó la fuente exacta de D35 y se concatenaron las respuestas en orden sin corregir, filtrar ni reinsertar filas. [Trazas y segmentos](wsp_lab/s3/context.json)

| Variante | Llamadas | Entrada + salida | Filas recuperadas | En posición | Tiempo de pared |
|---|---:|---:|---:|---:|---:|
| Consigna inicial | 1 | 580 + 12 | 0/26 | 0/26 | 263 ms |
| Consigna al final | 1 | 581 + 66 | 0/26 | 0/26 | 421 ms |
| Hasta cuatro filas por bloque | 7 | 947 + 651 | 18/26 | 4/26 | 2.482 ms |

Las explicaciones extra desplazaron filas. Los 651 tokens provienen de siete solicitudes. El efecto corresponde al procesamiento por bloques de un solo ejemplo, con mayor latencia y sin cambios de pesos. No hubo herramientas, memoria persistente ni rutas asistidas en las mediciones intrínsecas. No se incorporó Internet al agente ni se modificó el motor de PDF.

## Historial y reproducción

La carpeta Git principal de este entorno es de solo lectura y el acceso de Git por red falló al resolver el host. Se recuperó b36751c del bundle anterior. El checkpoint local 29afada ya incluía el lanzador adicional. Se incorporó el árbol de main 424da0e07e3624eda867019b220003f26474b79b desde GitHub comprobando los identificadores de objetos, en un historial independiente dentro de benchmarks/session3.git. Los archivos del proyecto reflejan esa actualización y esta investigación. La rama principal de trabajo sigue apuntando a 29afada y por ello muestra cambios locales. Se preservó el otro worktree. No hubo publicación remota.

La rama research/session3-retention se entrega en benchmarks/wsp-session3.bundle sin modelos ni motores. Los SHA-256 del [entorno](wsp_lab/s3/environment.json), los [controles](wsp_lab/s3/preregistered.json) y los manifiestos permiten verificar los artefactos locales. Para comprobar la sesión cerrada desde la raíz con Python 3.12 y Node, en Windows y con los GGUF locales presentes, ejecutar lo siguiente.

~~~powershell
git bundle verify .\benchmarks\wsp-session3.bundle
py .\wsp_lab\s3\audit.py
py .\wsp_lab\s3\confirm.py
node .\wsp_lab\check-dashboard.cjs
node .\wsp_lab\s3\check.cjs
~~~

Con los archivos presentes, confirm.py reutiliza respuestas, verifica la selección y vuelve a calcular las métricas. Los tests de los paneles usan DOM simulado en Node. Las inferencias y las medidas de GPU fueron reales. El proceso original fue diagnose.py, development.py, evaluate.py control v10, plan.py, study.py v13 hasta v21 en orden, study.py freeze, independent.py, confirm.py y context_check.py. La selección cerrada bloquea nuevas ediciones. Para reproducir los parches desde fa09335 en una copia de trabajo aislada en Windows, usar V0, V10 y las dependencias locales. En esa copia agregar el ejecutor wsp_lab/s3/study.py de la entrega final y copiar desde la misma carpeta plan.py, runtime.py y evaluate.py conservando sus bytes. Estos tres programas mantienen los finales de línea mixtos necesarios para los hashes previos. En la entrega final los atributos de Git ya conservan esos bytes. Ejecutar por orden en la copia sin candidatos previos para obtener mediciones nuevas. Conservar los resultados originales para contrastar los hashes.

~~~powershell
foreach ($n in 13..21) {
    py .\wsp_lab\s3\study.py "v$n"
    if ($LASTEXITCODE -ne 0) { throw "Error en V$n" }
}
~~~

**Próxima decisión.** Revisar primero las omisiones y los conflictos con la rúbrica. Una alternativa de investigación es medir la preferencia local por continuar frente a cerrar y por copiar un valor frente a sustituirlo en prefijos idénticos. Otra es contrastar la fragmentación con fuentes más diversas y medir el costo de mantener el orden. Ambas quedan pendientes de revisión. V10 permanece congelada.

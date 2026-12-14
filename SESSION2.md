# Duodecim LFM 350M · Sesión 2

[Panel interactivo](wsp_lab/evolution.html) · [Tabla CSV](wsp_lab/evolution.csv) · [Datos completos](wsp_lab/evolution.json) · [Bitácora](WSP_PROGRESS.md)

## Protocolo

El punto de partida es d6b8dca, de la sesión anterior. Se usan el mismo GGUF Q4_K_M original, la misma GTX 1660 Ti y el mismo ejecutable llama-completion b12977. Se verifican los hashes del motor y de dev.json. Cada respuesta sale de un proceso local independiente con la plantilla Jinja incorporada, temperatura 0, semilla 42, contexto 2048, máximo 256 tokens, Flash Attention y 99 capas solicitadas a la GPU. La función original lab.score califica las salidas. Los 100 casos contienen 96 consignas únicas. No se reutiliza el 34 % del servidor HTTP para atribuir diferencias a los pesos.

Los tres modelos históricos conservan sus resultados por caso. Cada intervención añade una nueva evaluación completa, un ensayo sintético con llama-bench y once diagnósticos exploratorios. Estos últimos miden delimitadores Markdown (3), conservación de variables (4) y selección literal de una herramienta (4). Se usan para investigar y desempatar. No se ejecutan herramientas ni código generado. La generación sintética corresponde a tg256 con cinco repeticiones. La dispersión entre mediciones impide interpretar diferencias pequeñas como aceleraciones.

### Contraste numérico

Se decodificaron las filas Q6_K de 1.110 tokens ASCII numéricos y 3.929 alfabéticos, de una a tres posiciones. Se restó la media por clase y longitud. Para cada columna de la matriz de salida del MLP se calculó el cociente entre la varianza de las proyecciones numéricas y alfabéticas. Es una medida geométrica de los pesos. No mide activación causal en una tarea.

En los bloques 0, 1, 4, 7 y 10 ninguna columna superó 2. En los bloques 13, 14 y 15 lo hicieron 3, 13 y 11 respectivamente. El máximo del bloque 14 fue 9,66. V5 y v6 modifican las filas correspondientes en la proyección ascendente Q4_K, conservando los códigos y cambiando solo sus multiplicadores de escala y mínimo. El recuento incluye únicamente valores efectivos que cambiaron después del redondeo. En el resto del informe los pesos y porcentajes también se calculan frente al original.

### Selección

El ranking exige al menos 200 tok/s y 21/30 en lógica. Ordena por aciertos estrictos y desempata por matemática, menos aciertos perdidos frente al original, variables, Markdown, selección de herramienta, aciertos relajados, menos pesos modificados y velocidad. Se incorporó el criterio de menor número de cambios tras el empate de v3 y v5 para no elegir una intervención más grande por una diferencia de velocidad inferior a la variación observada. Esta regla se fija antes de la validación separada.

## Reproducción

Usar Python 3.12 y NumPy para las intervenciones sobre canales y convoluciones. En esta sesión ya estaba disponible NumPy 2.3.5. No se descargaron modelos ni dependencias. El motor se encuentra en engines/llama.cpp y el archivo base en models.

1. Consultar el grafo de padres y los factores en `wsp_lab/recipes.json`. Los factores se aplican a los valores originales de cada zona indicada. Las regiones restantes se heredan del padre.
2. Para recrear los pesos históricos usar `py wsp_lab/wsp.py v1` y `py wsp_lab/wsp.py v2`. La evaluación del control y de ambas versiones se reanuda con `py wsp_lab/offline_dev.py --version v1` y el comando análogo para v2. Las mediciones sintéticas históricas y los logs deben conservarse en benchmarks.
3. En este entorno, `py wsp_lab/experiment.py v10` reconstruye o comprueba una variante sin sobrescribir el modelo existente. Si faltan padres, reproducir primero sus recetas. Una ejecución completa conserva las respuestas existentes, comprueba los hashes y reutiliza mediciones terminadas. Los nombres de archivo se reservan para una única combinación de pesos y configuración.
4. `py wsp_lab/tracker.py` actualiza las tres vistas. `py wsp_lab/verify_evolution.py` verifica los modelos y restaura los intervalos declarados en memoria para cotejar el SHA-256 con el original. `node wsp_lab/check-dashboard.cjs` prueba el JavaScript del panel con un DOM mínimo.
5. El archivo `wsp_lab/evolution-outputs.json` conserva las respuestas completas del control y, para cada versión, las respuestas que reemplazan a las del control. Las salidas de diagnóstico están separadas. Se pueden auditar sin los GGUF. Los archivos JSONL y las mediciones detalladas de esta sesión quedan en `benchmarks/session2`.

Para medir el rendimiento se utilizó `llama-bench.exe -m ARCHIVO.gguf -ngl 99 -fa on -p 512 -n 256 -r 5`. Los tiempos corresponden al motor y no incluyen el arranque repetido del proceso de evaluación.

### Pruebas de formato y comprensión

- V3 sumó un acierto en español sobre v1. V4 recuperó delimitadores de Markdown al costo de perder cinco objetos JSON.
- V5 no cambió respuestas matemáticas. La ablación de v6 cambió 15 y perdió el único acierto. Esto indica sensibilidad a esos canales, sin demostrar un algoritmo aritmético en ellos.
- V7 redistribuyó la atención temprana sin mejorar aciertos. V8 produjo diez salidas JSON analizables. Los cinco arrays conservaron el orden de entrada y fallaron la instrucción de invertirlo.
- V9 partió de v4 y reforzó dos aperturas JSON. Recuperó cinco objetos correctos y mantuvo tres pares de delimitadores solicitados. V10 aumentó el coeficiente central de las convoluciones 3 y 4 y normalizó cada filtro a su longitud original. Recuperó el nombre en text-10 y la traducción en text-19.

### Cierre de las diez intervenciones

V11 redujo la ganancia del MLP tardío. Perdió cuatro casos y se excluyó por quedar por debajo de 21/30 en lógica. En un diagnóstico adicional de Markdown produjo delimitadores repetidos sin un final verificable y se contabilizó como fallo. V12 probó una ganancia central de 1,35 con la misma normalización de filtros de v10. Ambas acertaron los mismos 43 casos. Se eligió v10 por el menor cambio en los pesos, 9.344 frente a 9.345. V12 registró 425,82 tok/s y v10 registró 421,79 tok/s. Son mediciones sintéticas de cinco repeticiones.

V10 gana ocho aciertos estrictos frente al original contemporáneo sin perder ninguno en desarrollo. Cinco corresponden a objetos JSON y tres a español. La precisión relajada pasa de 39 a 43. Al contar delimitadores Markdown se recuperan 3/3 frente a 1/3 en v1. Inspeccionar el código sigue siendo necesario. Por ejemplo, en el pedido de una función de Python, v10 escribe una suma y un print, sin definir la función solicitada. Los diagnósticos de conservación de variables y de selección literal de herramienta se mantienen en 0/4.

El commit 4a95da5 fijó el ganador y sus hashes antes de redactar las pruebas nuevas. La suma SHA-256 del modelo figura en `wsp_lab/frozen.json`. El archivo `wsp_lab/evolution-audit.json` registra los hashes verificados y las diferencias en bytes. Para v10, 19.199 bytes difieren respecto del original. Se comprobó que al reponer solamente las regiones declaradas se obtiene el SHA-256 del control en todos los casos. Las escrituras de comprobación ocurren en memoria.

## Validación tras congelar v10

Se redactaron 40 consignas después de la selección. Son independientes del desarrollo en el sentido de que no se usaron para seleccionar pesos y no duplican literalmente sus consignas. Las redactó el mismo investigador. Esta muestra pequeña no constituye una prueba ciega externa. No se leyeron casos del holdout. El control y v10 respondieron los 40 casos cada uno sin truncamientos.

| Categoría | Original | v10 |
|---|---:|---:|
| Aritmética | 0/8 | 0/8 |
| Variables | 0/6 | 0/6 |
| JSON | 0/6 | 2/6 |
| Español | 1/6 | 1/6 |
| Lógica | 1/6 | 1/6 |
| Markdown exacto | 1/4 | 1/4 |
| Herramientas | 0/4 | 0/4 |
| Total estricto | 3/40 | 5/40 |

Los dos aciertos adicionales son new-15 y new-17. En ambos casos el control ya produjo los pares clave-valor correctos dentro de un bloque Markdown. La variante devolvió el objeto sin delimitadores. No hubo pérdidas estrictas. La lista de new-19 muestra una regresión de contenido oculta por el formato. El original ordenó sus elementos correctamente dentro de una cerca de código y v10 entregó un orden incorrecto, también dentro de una cerca.

El diagnóstico relajado de lab.score acepta el último entero o extrae JSON de los delimitadores. En aritmética pasa de 6/8 a 7/8, en variables de 3/6 a 4/6 y en JSON queda en 3/6 para ambos. Las diferencias numéricas se limitan a un caso de cada clase. En new-06 v10 termina en 25 y en new-10 termina en 18. Las explicaciones adicionales incumplen la salida solicitada. El resultado independiente respalda una mejora de formato en objetos JSON y deja abiertas las preguntas sobre cálculo, español y selección de herramientas. No se hicieron ajustes con estas respuestas.

La batería nueva se conserva en [validation.json](wsp_lab/validation.json), con [salidas](wsp_lab/validation-outputs.json) y [puntuaciones estrictas](wsp_lab/validation-results.json). Se puede volver a comprobar con `py wsp_lab/validate_frozen.py`. Mantenerla separada de la búsqueda de pesos. El archivo [frozen.json](wsp_lab/frozen.json) fija el modelo y las entradas de selección.

El historial incremental se guardó en la rama independiente wsp-local. El bundle local de esta sesión es `benchmarks/wsp-session2.bundle`, con base 7baad56. Se verifica con `git bundle verify benchmarks/wsp-session2.bundle`. La rama principal no se modificó. El siguiente estudio debería evaluar por separado el cálculo y la capacidad de devolver solo un número, usando otra batería independiente tras congelar la siguiente familia.

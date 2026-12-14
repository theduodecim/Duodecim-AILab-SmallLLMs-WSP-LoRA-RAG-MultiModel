# 2026-12-14 — WSP, Nano Agent y Document Engine

**Estado:** checkpoint de cierre de sesión (UTC-3).
**Objetivo:** mejorar la inteligencia intrínseca de un modelo pequeño sin aumentar parámetros, manteniendo generación sostenida >=200 tokens/s. El agente y el motor documental complementan ese objetivo; no lo sustituyen.

## 1. Entorno y modelo

| Elemento | Configuración |
|---|---|
| GPU | GTX 1660 Ti, 6 GB |
| OS | Windows |
| Python | 3.14.7 (comando py) |
| Motor | llama.cpp b12977, CUDA |
| Modelo base | LFM2.5-350M-Q4_K_M.gguf |
| Parámetros | 354,48 M |
| Tamaño | 216,41 MiB |
| Variante local utilizada | Duodecim-LFM-350M-WSP-v10.gguf |
| Servidor de modelo | 127.0.0.1:8097 |
| Interfaz Nano Agent | 127.0.0.1:8098 |

El modelo original, motores, backups y salidas de evaluación se mantienen localmente. No se publican pesos ni se modifican en esta rama.

## 2. Investigación WSP (resultados locales reportados)

Estos resultados proceden de los experimentos locales de la sesión y deben reconciliarse con los logs y commits de Astra/Codex antes de considerarlos evidencia reproducible publicada. La rama remota main sigue en 7baad56 al cierre de esta sesión.

| Variante / evaluación | Resultado |
|---|---|
| V0, dev por servidor | 34/100 |
| V0, holdout histórico | 10/40 |
| V0, control CLI de sesión | 35/100 |
| V1, dev CLI | 40/100 |
| V2, dev | 36/100 |
| V10, dev | 43/100 |
| V10, matemática / lógica / instrucciones / español | 1/30 / 21/30 / 10/20 / 11/20 |
| Evaluación nueva independiente, V0 -> V10 | 3/40 -> 5/40 |
| JSON independiente, V0 -> V10 | 0/6 -> 2/6 |
| Selección de herramientas independiente | 0/4 ambos |
| V0, tg256 sintético | 377,72 ± 49,48 tok/s |
| V1, tg sintético reportado | 387,09 tok/s |
| V10, tg sintético reportado | 421,79 tok/s |

V10 modificó aproximadamente 9.344 pesos efectivos (0,002636% de los parámetros), según el informe local. V12 empató la puntuación de V10 con mayor intervención. V10 se eligió para las pruebas prácticas. El checkpoint local reportado b36751c no está publicado aquí.

La mejora de 34% a 43% mezcla condiciones de ejecución históricas; usar el control contemporáneo comparable de 35% cuando corresponda. El aumento independiente de 3 a 5 aciertos es pequeño. No demuestra generalización robusta ni razonamiento avanzado. Conservar el original, los hashes, los datos de evaluación y los resultados negativos. No ajustar pesos usando el conjunto independiente.

## 3. Arquitectura implementada

Nano Agent es un cliente local separado de la interfaz original de llama.cpp. Una sola inferencia por solicitud, excepto operaciones deterministas explícitas como aritmética. Chat y Agent son modos separados; no hay memoria persistente ni streaming.

Herramientas: reply, create_file, create_folder, read_file, list_files, calculate y create_pdf. Las extensiones de texto están permitidas de forma explícita; PDF tiene una ruta de escritura propia. No se permite shell, edición, borrado, sobrescritura ni ejecución de código generado.

El agente propone una acción JSON, valida argumentos y rutas, muestra una vista previa y exige confirmación explícita antes de escribir. El token de confirmación expira y es de un solo uso. La interfaz aplica controles de host/origen y CSRF. Los errores muestran diagnósticos limitados. La protección de archivos es una allowlist de aplicación, no aislamiento garantizado por el sistema operativo; existe riesgo residual de carreras con procesos locales hostiles.

## 4. Historial de implementación publicado

| Commit | Hito |
|---|---|
| 2faac14 | Runtime inicial, herramientas seguras y tests |
| f27d88b | Interfaz web Chat/Agent, confirmación |
| aa62e4d | Esquemas exactos por herramienta y diagnóstico |
| 7eae2be | Document Engine V1, perfiles y tests |
| 21d03f0 | Routing asistido de PDF y esquema compacto |

Todos estos commits pertenecen a feat/nano-agent. No se ha fusionado main.

## 5. Motor documental

Se inventariaron 91 PDFs dentro de un repositorio privado de enseñanza (1.015 entradas). Se inspeccionaron tres fuentes HTML/CSS; no se renderizó visualmente la totalidad de los PDFs. No se copió material privado al proyecto.

Perfiles: educativo (azul #2F5D8A), técnico (terracota #B4552D) y ejecutivo (adaptación imprimible azul/navy). ReportLab 4.5.1 instalado y probado localmente. A4, títulos, secciones numeradas, tarjetas semánticas, tablas con encabezados repetidos, diagramas de flujo, código, listas y pie paginado. Tipografía Helvetica/Courier por portabilidad. No incluye todavía imágenes, gráficos estadísticos, adjuntos, revisión factual ni auditoría visual automatizada. Ver [DESIGN.md](../../nano_agent/DESIGN.md).

El modelo genera título y contenido; el renderizador compone el PDF localmente. Para peticiones afirmativas explícitas, el runtime fija el nombre seguro y perfil, restringiendo la salida a título/contenido. Esta asistencia no se atribuye a inteligencia intrínseca; el benchmark original usa route=False.

## 6. Evidencia de ejecución local

| Suite | Resultado |
|---|---|
| Seguridad de archivos | 8/8 |
| Esquemas | 3/3 |
| Web | 6/6 |
| PDF | 7/7 |
| Routing PDF | 6/6 |
| Total final | 30/30, 1,250 s |

Las pruebas automatizadas usan mocks para inferencia; no prueban la calidad del modelo real. Los HTTP 403 de pruebas son intencionales. Se observó un ResourceWarning no fatal al limpiar HTTPError.

Muestras deterministas generadas sin inferencia: muestra_educativo.pdf (3.103 bytes), muestra_tecnico.pdf (3.116), muestra_ejecutivo.pdf (3.097). La existencia de un PDF válido no demuestra calidad visual ni cumplimiento semántico.

| Prueba real con V10 | Resultado |
|---|---|
| Crear hello.txt | PASS, 10 bytes, 28 tokens, 264,52 tok/s, 0,76 s hasta propuesta |
| Prompt habitual de resumen PDF | reply sin acción, 62 tokens, 247,12 tok/s, 1,11 s |
| Solicitud explícita create_pdf antes de routing | Rechazada: ruta no autorizada |
| PDF asistido prueba.pdf | Creado, 1.994 bytes; 40 tokens, 186,39 tok/s, 0,61 s hasta propuesta |
| PDF asistido prueba_contenido.pdf con texto fuente | Creado, 2.146 bytes; velocidad no registrada |

La inspección de las capturas confirmó que prueba.pdf contenía solamente título y encabezado de sección. prueba_contenido.pdf contenía título y un párrafo, omitiendo conceptos, tabla, diagrama y recomendaciones proporcionados. Ambos fallaron el criterio de completitud. Los tiempos hasta propuesta no incluyen confirmación ni renderizado. Los resultados de velocidad cortos no son equivalentes a tg256 sintético; 186,39 tok/s quedó por debajo del objetivo en esa prueba.

## 7. Fallos y decisiones

- WinError 10061: llama-server no estaba escuchando; no era un fallo de PDF. El usuario creó un lanzador BAT local, no incluido todavía en Git. Debe mejorarse con verificación de salud y prevención de instancias duplicadas.
- Esquema inicial demasiado permisivo: corregido con oneOf y campos exactos.
- Selección de herramientas inestable: routing explícito reduce dificultad sin otra inferencia.
- Rutas inválidas: corregido para peticiones PDF explícitas mediante nombre fijado por aplicación, conservando validación y confirmación.
- Documento vacío o incompleto: defecto del contenido y de la validación de suficiencia. No se resolvió. El motor acepta documentos estructuralmente válidos pero semánticamente insuficientes.
- Causa de finalización temprana no confirmada: distinguir limitaciones del checkpoint, chat template, gramática, terminación y configuración de inferencia mediante controles.
- No se ha demostrado calidad comparable a Sonnet ni >=200 tok/s sostenidos en documentos completos.

## 8. Reproducción

Se mantienen dos worktrees hermanos: small_llm_test (modelos y experimentos) y small_llm_agent (agente). No mover ni fusionar manualmente sin revisar el estado Git.

Desde small_llm_test, iniciar servidor en una terminal:

```powershell
.\engines\llama.cpp\llama-server.exe -m ".\models\Duodecim-LFM-350M-WSP-v10.gguf" -ngl 99 -fa on -c 2048 -np 1 --host 127.0.0.1 --port 8097
```

Desde small_llm_agent, en otra terminal:

```powershell
py -m pip install -r .\nano_agent\requirements-pdf.txt
py -m unittest discover -s nano_agent -v
py .\nano_agent\web.py --model-port 8097 --port 8098
```

Navegar a http://127.0.0.1:8098. Generar muestras deterministas con py .\nano_agent\pdf_demo.py. El workspace está en small_llm_agent/agent_workspace y sus salidas no se versionan. No ejecutar inferencia simultánea mientras se mide WSP.

## 9. Plan de próxima sesión

### P0 — Modelo e investigación

- [ ] Consolidar los commits y evidencia local de Astra sin perder cambios.
- [ ] Comparar V0 y V10 bajo mismo motor, chat template, contexto, sampling, semilla, límite y gramática; registrar finish_reason, tokens y latencia.
- [ ] Investigar terminación prematura y pérdida de contenido; contrastar generación libre y JSON restringido, sin asumir que los pesos causaron el problema.
- [ ] Añadir casos de seguimiento de instrucciones, preservación de contenido, completitud y estructura. Separar dev de nueva evaluación ciega.
- [ ] Buscar nuevas modificaciones WSP controladas, reproducibles y reversibles. Preservar original y número de parámetros.
- [ ] Medir rendimiento real en generaciones correctas largas y reportar resultados negativos; objetivo >=200 tok/s sostenidos.

### P1 — Agente

- [ ] Validar completitud antes de confirmar PDF: rechazar únicamente títulos, detectar ausencia de componentes explícitos y advertir sobre contenido insuficiente sin inventarlo.
- [ ] Benchmark separado de routing autónomo y asistido; medir calidad del contenido y latencia de renderizado.
- [ ] Arranque único con health check, control de errores y sin lanzar modelos duplicados.
- [ ] Revisar unificación de worktrees tras integrar cambios locales, sin sobrescribir archivos.

### P2 — Document Engine

- [ ] Auditoría visual real de todas las páginas del corpus de diseño privado, excluyendo documentos administrativos y datos de terceros.
- [ ] Catálogo de componentes y perfiles basado en evidencia; ampliar tarjetas, diagramas, gráficos, imágenes y control de paginación según hallazgos.
- [ ] Renderizar y comparar cada salida, inspeccionar recortes, solapamientos y legibilidad.
- [ ] Usar el prompt habitual de resumen de clase como criterio de aceptación, con notas ficticias y sin publicar información de alumnos.

## 10. Criterio de éxito

Un PDF de prueba debe incluir el contenido requerido, no solo existir. Evaluar fidelidad a notas fuente, estructura, corrección factual, componentes solicitados y calidad visual; reportar los tokens/s del modelo por separado del tiempo total y del renderizador. No declarar equivalencia con modelos grandes sin pruebas.

La prioridad es mejorar el modelo; no ocultar sus limitaciones mediante plantillas o asistencia del runtime.

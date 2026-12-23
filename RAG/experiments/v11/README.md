# Musical RAG v1.1 · laboratorio remoto

[Protocolo y extensiones](../../docs/v11-protocolo.md) · [Informe](../../docs/v11-investigacion.md)

Los scripts corren desde la raíz del repositorio. Se necesita el entorno local de Studio, Node con SQLite, JDK y TuxGuitar, el perfil remoto configurado y PyGuitarPro 0.11 con attrs en RAG/private/validation o en Python. No se cargan modelos locales. La consulta a SQLite usa sólo lectura. La segunda verificación crea su propia base en memoria y nunca persiste la carpeta de escucha como raíz de la biblioteca.

## Reproducción

Las órdenes remotas consumen cuota. Usá un identificador nuevo por ensayo para evitar mezclar configuraciones. El valor predeterminado v11b identifica la investigación original. No ejecutar dos procesos de generación simultáneos. Una llamada completada queda en caché, incluidos rechazos. Los errores HTTP transitorios 429, 502, 503 y 504 admiten hasta dos reintentos respetando el tiempo de espera numérico. Los errores de notación no reciben otro intento.

```powershell
$env:RAG_RUN = 'v11-replica1'
$lab = 'RAG/experiments/v11'
node "$lab/prepare.mjs"
node "$lab/prepare.mjs" --timing
node "$lab/run.mjs" --remote
node "$lab/select.mjs"
node "$lab/run.mjs" --remote --refine
node "$lab/run.mjs" --remote --ablate
node "$lab/select.mjs"
.venv/Scripts/python.exe -X utf8 "$lab/export.py" --confirm
node "$lab/verify.mjs"
node "$lab/rank.mjs"
node "$lab/audit.mjs"
node "$lab/listen.mjs"
.venv/Scripts/python.exe -X utf8 "$lab/pack.py" --confirm
node --test "$lab/protocol.test.mjs"
```

## Cómo leer el expediente privado

Dentro de RAG/private/ seguido del nombre del ensayo, abrir primero escucha.zip. La planilla pide puntuar de 1 a 5 y anotar problemas. Evitar ver la clave hasta finalizar la escucha. Se usa una copia con título neutro y se deduplican secuencias idénticas de la misma consigna. Las versiones con nombre visible quedan en listen/. Para auditar una decisión abrir index.html en local. No publicar el HTML, los CSV ni los JSON.

| Archivo o sufijo | Interpretación |
|---|---|
| design.json y remote.json | Consignas, criterios previos, gramática, esquema y parámetros del proveedor |
| ref-01.json | Cinco ventanas de fuentes distintas con identificadores locales, puntuaciones, perfiles individuales, evaluación del ranking y contexto |
| 01A.json a 01H.json | Mensajes efectivos, respuesta original y normalizada, uso, modelo y tiempo de pared en ms. E conserva la decisión de selección |
| 01X.json y 01P.json | Segundo candidato con prompt D y plan que recibe G |
| -transport.json | Intentos fallidos previos. Ya figuran en attempts de la llamada final |
| -music.json | Eventos antes de digitación, metas, medidas, comparación de secuencias y sugerencias de revisión |
| -gp5.json y tux.json | Posiciones, eventos releídos, discrepancias, SHA-256 y control con el segundo lector |
| rank.json y CSV | summary por arquitectura, rows general y por muestra, byPrompt y byDimension por criterio, pairs para contrastes, calls por solicitud |
| audit.json y timing.json | Diagnóstico histórico, coincidencias con ejemplos, pérdida por etapa y repetición cronometrada de recuperación |
| blind-key.json | Correspondencia privada entre código de escucha y variantes |

La carpeta v11 contiene el preensayo fallido, con su gramática inicial. El commit 00be790 documenta el diseño inicial. La ronda v11b conserva el mismo diseño musical y cambia la notación de los silencios y sostenimientos. No se altera el perfil remoto ni se utilizan Tavily, el motor de generación de producción o la biblioteca de proyectos de Studio.

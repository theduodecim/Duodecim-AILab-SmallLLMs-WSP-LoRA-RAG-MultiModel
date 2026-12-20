# Duodecim Studio · arquitectura local 0.2

## Inicio y cierre

La ventana Tauri 2 se crea después de que el proceso Node propio confirma por stdout que obtuvo 127.0.0.1:1420. La aplicación rechaza otro listener en ese puerto y restringe la navegación al origen local. El puerto fijo mantiene el mismo almacenamiento WebView2 entre sesiones. Node sirve la salida de Vite desde dist y acepta POST JSON del mismo origen, hasta 256 KiB. El modelo de confianza es una sola cuenta local. Host y Origin no autentican procesos locales.

La compilación guarda dos líneas en `%LOCALAPPDATA%\Duodecim Studio\workspace.txt` mediante desktop-config.mjs. Son las rutas de Node y de apps/duodecim-studio en la copia de trabajo. El ejecutable usa esas rutas también desde el menú Inicio. El binario y el instalador se destinan a este equipo de investigación. Conservar el proyecto, dist y las dependencias en disco. No se distribuyen modelos, motores, entornos Python ni credenciales. No cargar configuraciones de terceros.

La interfaz puede funcionar sin llama.cpp. [services.mjs](services.mjs) detecta los dos GGUF por nombre. Para iniciar un servicio comprueba el puerto 8091 y la VRAM ocupada con nvidia-smi (umbral heredado de 3000 MiB). [launch.py](../../next_lab/launch.py) valida los hashes y el puerto, repite el control de GPU y en modo Studio rechaza otro llama-server visible. El modelo sirve texto o embeddings de manera excluyente. No se reservan recursos frente a carreras con programas externos. Se puede consultar un servidor compatible ya activo, sin control de su ciclo de vida.

La ventana mantiene abierto stdin del backend. Al cerrarse, Node deja de aceptar conexiones y cierra stdin de su propio launcher. Python termina exclusivamente el proceso que creó y espera su salida. No se envían señales a procesos por nombre o puerto. Una ventana de TuxGuitar abierta por el usuario sigue siendo independiente.

## Partitura y audio

[score.ts](score.ts) describe un fragmento con título, consigna, afinación MIDI de agudo a grave y 1–16 compases. Un compás contiene BPM, métrica y figuras ordenadas. Una figura contiene duración y cero o más notas, una por cuerda. La posición se deriva de la suma de duraciones en semicorcheas. Los silencios son figuras sin notas. La migración conserva el formato anterior de ocho trastes. [music.mjs](music.mjs) comprueba límites y totales antes de guardar o exportar. No hay evaluación ergonómica completa de digitaciones.

[Player.tsx](Player.tsx) programa ataques con el reloj de Web Audio y actualiza la posición en pantalla. Síntesis por armónicos, envolvente y distorsión opcional. Evita depender de un dispositivo MIDI, bancos SoundFont o una red. El resultado permite revisar las alturas y el tiempo. Las técnicas de guitarra no se reproducen con fidelidad instrumental.

## Generación y exportación

[generator.mjs](generator.mjs) recibe fragmento, modelo y opciones. Devuelve una propuesta independiente y una traza con decisiones, reglas, correcciones y validación. El motor local elige motivos con una semilla. A restringe la salida del modelo a trastes admisibles de un compás de corcheas. B solicita un contorno y lo desarrolla por reglas. C solicita índices en una paleta tonal y los adapta por reglas. Los tres usan el esquema de salida de llama.cpp y validación posterior. No se sustituye un fallo del modelo por una generación local silenciosa.

La consulta libre y el ranking SMTR son independientes. La exportación confirmada usa exclusivamente set_song_info, add_measure, create_track, add_beats y save_song con AJV y esquemas MCP descubiertos. Cada sesión escribe en su propio directorio del sandbox. [StudioRests.java](StudioRests.java) usa el plugin GTP de TuxGuitar para reconstruir los silencios omitidos por el bridge y releer el GP5. Sólo se publica el archivo si concuerdan notas, efectos y estructura. La apertura requiere otra confirmación.

## Evolución

Los contratos de validate, generate, inspect, exportGp5 y openGp5 son operaciones independientes. Para fase 3 falta registrar un plan con identificadores de versión, dependencias, argumentos validados, estado, confirmación asociada a la versión y evidencia de lectura posterior. Una reanudación deberá distinguir una escritura ya efectuada de una operación pendiente. No existe ejecución autónoma de planes. Para fase 4 las propuestas se podrán asociar a secciones de una composición sin reemplazar la versión fuente.

## Cambio de flujo en 0.2.1

Creativo llama a /generate y aplica la partitura sólo después de la validación. Los controles de escritura MCP siguen requiriendo confirmación. Para riffs, melodías y estribillos con IA se usa C. Se conserva una copia anterior en memoria y se bloquea la edición mientras se resuelve la solicitud. Las respuestas libres de /analyze y el paso Proponer → Llevar al editor quedan en Experimental. La opción de prueba --preview cambia únicamente el origen local de Studio a 127.0.0.1:1421 para aislar la biblioteca de una ventana ya abierta. El servidor de modelos permanece compartido en 8091.

## Arreglo en 0.2.2

[interpret](intent.mjs) se comparte entre el panel y el servicio. Los parámetros enviados prevalecen sobre las pistas del texto. [arrangement](arrangement.mjs) convierte denominadores a semicorcheas con signo, valida la duración y busca digitaciones contiguas de fundamental y quinta o de tríada en estado fundamental. Prioriza posiciones bajas y limita la extensión a cuatro trastes. Las raíces explícitas prevalecen sobre la escala.

Con símbolos, Local usa la posición de menor coste. En B se desarrolla el contorno con la semilla y en C se toma un índice por compás del motivo cíclico. La mitad superior de la paleta favorece la segunda posición cuando existe. El modelo puede producir el mismo resultado que Local. La traza identifica la posición usada. Sin símbolos, el motivo alimenta la melodía y las reglas de estilo. A conserva el formato directo de referencia. El servicio de escritorio se carga al iniciar el proceso y requiere reiniciar Studio tras una actualización.

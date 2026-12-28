# Duodecim Hybrid + Laya Open

Prueba local de dos modelos con dos herramientas de lectura de PokéAPI. Laya selecciona el recurso y evalúa qué campo del resultado responde a la solicitud. Ante un 404 o argumentos inválidos, decide si el usuario dio un nombre alternativo. Hybrid genera los argumentos JSON y redacta la respuesta final a partir del campo elegido. El orquestador valida y normaliza el nombre, restringe los destinos a PokéAPI y permite un solo reintento. En el control **Hybrid solo**, Hybrid también toma las decisiones.

## Reproducción en Windows

Desde la raíz del repositorio, prepara Python 3.12, los artefactos locales de Hybrid y el runtime de Laya. El script de preparación reutiliza los archivos existentes del checkpoint fijado. [Guía de Hybrid](../../next_lab/RESUME.md) · [Laya v0.6.0](https://github.com/NandhaKishorM/laya/releases/tag/v0.6.0) · [Checkpoint multilingüe](https://huggingface.co/convaiinnovations/laya-multilingual/tree/d271d5625fc09acfb6e28398584275fdbec9134f) · [PokéAPI](https://pokeapi.co/).

1. Ejecuta `pwsh -NoProfile -File ./apps/duodecim-agent-lab/setup.ps1` una vez.
2. Arranca Hybrid con `npm run dev:hybrid` y deja abierto el servidor local.
3. En otra terminal, ejecuta la comparación con un archivo de salida nuevo.

```powershell
.\apps\duodecim-agent-lab\.venv\Scripts\python.exe -X utf8 apps/duodecim-agent-lab/experiment.py --output duodecim-agent-run.jsonl
```

`--case peso` ejecuta un solo par. Se requiere acceso a PokéAPI durante la ejecución. Los dos modelos hacen inferencia local. El JSONL conserva las solicitudes, las distribuciones de Laya, la salida original de llama.cpp, las llamadas HTTP, la respuesta final y los tiempos. Se alterna el orden de los modos por caso. El éxito exige la secuencia de consultas y códigos HTTP esperados, el campo correcto y la respuesta en el formato pedido.

## Gateway restringido y embeddings compartidos

`gateway_managed.py` es el adaptador local usado en las pruebas aisladas de Fase 5. Requiere un token efímero en `DUODECIM_GATEWAY_TOKEN` (32 caracteres como mínimo). Usa Python y el checkpoint de Laya que ya estén disponibles. El catálogo y el chat quedan en `127.0.0.1:8092/v1`. Las propuestas de herramientas se devuelven al cliente que posee la autorización y la ejecución.

Para reproducir el ensayo de embeddings, usá el lanzador existente desde el árbol que tiene el GGUF, con `next_lab/launch.py --studio --embeddings --port 8093`. Verificá primero que no haya otra instancia de llama.cpp y que la escucha pertenezca al ejecutable esperado. En el build observado esa escucha atendió chat y embeddings en un único proceso. El ensayo combinado levanta `gateway_managed.py --checkpoint <ruta-local> --hybrid-port 8093 --semantic-context` con el token en el entorno. El catálogo del motor se verifica al arrancar. El modo por defecto usa solo el contexto léxico y conserva 8091 como puerto de Hybrid.

Los scripts `phase5_live.py` y `phase5_embeddings.py` reproducen las baterías pequeñas de chat, transporte y recuperación. `phase5_embeddings.py --shared-gateway` prueba argumentos con historial estructurado en el modo combinado. `test_gateway_managed.py` cubre el protocolo con respuestas controladas. El backend llama.cpp de esta prueba se abrió solo para el ensayo manual aislado y requiere autenticación antes de habilitar el arranque automático. [Resultados y límites de Fase 5](../../docs/progress/2026-12-28-opendots-desktop-phase5.md).

## Resultados del 23 de diciembre de 2026

Hybrid Next Q4_K_M en llama.cpp b12977-1579b0254 con GTX 1660 Ti. Laya 0.6.0 con el checkpoint multilingüe `d271d562` en CPU con cuatro hilos, Python 3.12.10, PyTorch 2.16.0 y Transformers 5.27.1. [Registro JSONL](evidence/2026-12-23-paired-v4.jsonl) · [Bitácora de las cuatro iteraciones](../../docs/progress/2026-12-23-agent-lab.md).

| Caso | Hybrid solo | Hybrid + Laya |
| --- | --- | --- |
| Peso de Pikachu | Consultó el recurso de movimientos | **60** |
| Potencia de Thunderbolt | Devolvió los PP (15) | Consultó el recurso de criaturas |
| Primer tipo de Bulbasaur | Identificó `grass` en una frase | Identificó `grass` en una frase |
| Precisión de Tackle | **100** | **100** |
| Altura de Snorlax | **21** | **21** |
| Recuperación de un 404 | Dio por terminada la consulta | **3**, con Eevee como alternativa |
| **Éxito estricto** | **2/6** | **4/6** |
| **Tiempo total mediano** | **761 ms** | **836 ms** |

En la recuperación, Laya eligió `criatura` (99,41 %) y, tras el 404 real, eligió `retry` (81,08 %). Hybrid generó `Eevee`. PokéAPI devolvió HTTP 200 con `height=3`. Laya eligió `height` (55,56 %) y Hybrid respondió `3`.

Los seis casos en español e inglés se reutilizaron al ajustar los prompts. La selección se limita a dos familias de consultas. Falta medir abstención para solicitudes fuera de alcance, calibración en este dominio y robustez con casos nuevos. Las latencias de extremo a extremo incluyen la red y excluyen la carga inicial. El registro incluye el tiempo de CPU del proceso del laboratorio y muestras globales de GPU antes y después de cada caso.

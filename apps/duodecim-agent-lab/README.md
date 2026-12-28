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

El catálogo y el chat de `gateway_managed.py` se sirven en `127.0.0.1:8092/v1`. El adaptador requiere credenciales efímeras distintas de al menos 32 caracteres en `DUODECIM_GATEWAY_TOKEN` para sus clientes y `DUODECIM_HYBRID_TOKEN` para llamar a Hybrid. Hybrid debe estar autenticado y servir chat y embeddings en el mismo proceso en `127.0.0.1:8093` de forma predeterminada. El gateway verifica el catálogo y la protección de ambos endpoints antes de abrir su escucha. El cliente de OpenDots conserva la autorización y la ejecución de propuestas de herramientas.

Desde el árbol de OpenDots Desktop, reproducí el ensayo aislado de autenticación en Windows con el árbol local que contiene el GGUF, llama.cpp y el entorno Python existentes.

```powershell
.\apps\duodecim-agent-lab\verify-secure-hybrid.ps1 -ArtifactRoot '..\small_llm_test'
```

El controlador comprueba los puertos y la identidad de los procesos propios. Usa el lanzador ya instalado, carga la clave del motor desde un archivo temporal con ACL privada y cierra los procesos que inició. En la prueba activa `--hybrid-only --semantic-context` para comprobar el transporte común y el acceso a embeddings. Para un ensayo con Laya, el gateway requiere `--checkpoint <ruta-local>`. La recuperación por defecto es léxica y `--semantic-context` añade el mecanismo de embeddings existente al mismo motor.

`phase5_live.py` usa el token del cliente. `phase5_embeddings.py` usa la credencial de Hybrid para las pruebas directas y `--shared-gateway` usa además la credencial del cliente para probar argumentos con historial estructurado. `test_gateway_managed.py` cubre el protocolo con respuestas controladas. El arranque coordinado desde Desktop sigue pendiente. [Resultados iniciales de Fase 5](../../docs/progress/2026-12-28-opendots-desktop-phase5.md) · [Verificación de seguridad](../../docs/progress/2026-12-28-opendots-desktop-phase5-followup.md).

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

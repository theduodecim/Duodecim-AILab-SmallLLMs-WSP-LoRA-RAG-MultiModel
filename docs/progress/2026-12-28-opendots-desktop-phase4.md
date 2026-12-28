# OpenDots Desktop · Fase 4 · 28 de diciembre de 2026

Implementación en `feat/opendots-desktop` a partir de `9790e98`. [Guía del panel](../../apps/opendots-desktop/README.md) · [Arquitectura](../../apps/opendots-desktop/ARCHITECTURE.md) · [Fase 3.1](2026-12-28-opendots-desktop-phase31.md)

## Implementación

- **Panel.** La ventana local de configuración contiene una lista de perfiles, editor, estado del proceso, catálogo, prueba de chat y acciones de guardado, aplicación y recuperación. Las plantillas incluyen NVIDIA NIM, proveedores compatibles, llama.cpp, Duodecim Hybrid y Hybrid + Laya Open. Las URL y los IDs se pueden editar. Hybrid usa el ID que devuelva su catálogo cuando el servicio esté disponible.
- **Reutilización.** Se consultó Duodecim Studio 0.2.4 (`e2ae882`), en particular `Remote.tsx`, `remote.mjs`, `remote-protocol.mjs`, `connections.css` y `connections-smoke.mjs`. Se adaptaron el formulario, el tratamiento de claves, la validación de URL, los plazos y las categorías de error. OpenDots usa directamente DPAPI desde Rust y el `fetch` de Node.
- **Persistencia.** `model-profiles.json` contiene las entradas, las revisiones y la configuración de arranque confirmada, junto a una configuración anterior para recuperarla. Las escrituras son atómicas. Los valores protegidos con DPAPI solo se abren en el backend cuando se necesitan. La prueba usa un proceso Node transitorio, con entrada privada y tiempo límite. Se conserva el perfil de navegador de la instalación.
- **Cambio de modelo.** Cuando hay un servidor propio, el panel pide confirmación con un aviso de posibles interrupciones. El supervisor espera el cierre y comprueba el PID y la escucha del proceso nuevo antes de confirmar el perfil. El arranque recibe `OPENAI_BASE_URL`, `OPENAI_API_KEY` y `OPENAI_MODEL` por el entorno. Si falla al cambiar un servidor propio, intenta volver a la última configuración que funcionó. Las instancias externas se conservan.
- **Pruebas del proveedor.** El catálogo consulta `GET /models` bajo la Base URL normalizada. El ID manual sigue disponible cuando el catálogo no existe o está vacío. La prueba de inferencia exige una acción explícita y usa una solicitud de chat pequeña. Muestra el resultado, el estado HTTP y la latencia sin devolver al panel el cuerpo de la respuesta.

## Verificación automatizada

| Prueba | Evidencia |
|---|---|
| `npm test` | Pasaron 19 pruebas Rust y 4 de Node. El controlador auxiliar de cierre forzado se ejecuta como subproceso del caso correspondiente. |
| Perfiles y DPAPI | Creación, edición sin reingresar la clave, persistencia tras recargar, eliminación, rechazo de cambio de URL con clave anterior, descifrado local correcto y rechazo de un valor que no es un blob válido. El texto plano no figura en el archivo ni en la vista IPC. |
| Proveedor sintético | Catálogo, ID manual, catálogo ausente y vacío, token incorrecto, HTTP 503, timeout, redirección GET y POST sin solicitud al destino, validación del tamaño de la solicitud de chat y clave local simbólica. La prueba usa respuestas sintéticas. |
| Cambio y recuperación | Arranque propio original, rechazo de cambio sin confirmación, nuevo PID y lectura de las tres variables en el proceso de prueba, fallo de arranque inducido, recuperación del perfil previo, conservación de la preferencia y restauración de la configuración original. La prueba comprobó los bytes de `.env`. |
| Regresión | Conflictos de puertos, identidad de procesos externos, duplicados, timeout, cierre cooperativo y forzado, inyección y restauración, perfiles WebView2 y transporte sintético previamente cubierto. |

## Verificación gráfica y producción aislada

Se ejecutó aparte el ensayo Rust de producción sobre la copia aislada y pasó. El ejecutable Windows x64 de esta fase se compiló offline con Node 24.24.0, npm 11.21.3 y el kit local GNU. Se reutilizó el `dist` de OpenDots original. La interfaz gráfica usó AppData de prueba y el proveedor sintético en `127.0.0.1:56941`.

| Prueba funcional | Resultado |
|---|---|
| Catálogo e inferencia desde el panel | Se recuperaron dos IDs con HTTP 200 en 53 ms. Se seleccionó `fixture-model-a` en el catálogo y se recibió una finalización sintética con HTTP 200 en 59 ms. |
| Guardado y DPAPI | El campo volvió vacío con la indicación «Clave guardada». Se observó un blob protegido de 230 bytes y ausencia de la clave simbólica en claro en el archivo de perfiles. |
| Aplicación y visor original | Se confirmó el aviso de reinicio. El PID de la escucha pasó de 26684 a 31148. El panel confirmó el perfil y se pudo abrir la página sintética dentro de la interfaz original. |
| Reapertura y edición | Otro lanzamiento inició OpenDots con PID 30816 y recuperó `fixture-model-a`. La prueba con la clave guardada, sin reingresarla, devolvió HTTP 200 en 55 ms. Se escribió manualmente `fixture-model-b` y apareció «Reinicio necesario» mientras seguía activa la revisión anterior. |
| Cambio y recuperación | `fixture-model-b` se aplicó al PID 5064. **Volver al perfil anterior** recuperó `fixture-model-a` con PID 5804. **Recuperar configuración original** volvió al arranque habitual con PID 30736. Se observaron cierres por Ctrl+C y el respaldo por Job Object al vencer el plazo cooperativo. |
| IPC de WebView2 | El visor del fixture en `127.0.0.1:56943` mostró que Tauri denegó `server_status`, `stop_server` y `model_profiles`. La API global estaba ausente. |
| Integridad | Los hashes de `.env` personal, de la copia aislada y del fixture IPC conservaron sus valores. Los puertos de prueba se liberaron al cerrar los procesos. |

Capturas del ejecutable Windows, con datos sintéticos.

- [Catálogo y Model ID elegido](evidence/opendots-phase4/panel-catalogo.jpg)
- [Prueba de chat sintética](evidence/opendots-phase4/panel-prueba-chat.jpg)
- [Perfil aplicado y guardado para el siguiente arranque](evidence/opendots-phase4/panel-perfil-aplicado.jpg)
- [Interfaz original tras aplicar el perfil](evidence/opendots-phase4/opendots-despues-del-cambio.jpg)

Ejecutable `apps/opendots-desktop/src-tauri/target/x86_64-pc-windows-gnu/release/opendots-desktop.exe`. Encabezado PE x64 `8664`. SHA-256 `a4772bcf43bf558c8facb492c312db49dfea3154ae2151f4c88f0afae6dccc09`.

## Redirecciones y límites

El perfil del panel admite HTTPS y HTTP en loopback, rechaza URLs con credenciales, consultas o fragmentos y detiene las respuestas 3xx de sus dos sondas. La API key de una URL guardada exige reingreso si cambia ese destino. [Fetch de Node](https://undici.nodejs.org/api/Fetch) · [DPAPI de Windows](https://learn.microsoft.com/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata).

En la revisión aislada de OpenDots `2f2884d`, el cliente de chat crea `openaiCompatibleText` con `apiKey`, `baseURL` y sin política de redirección. El adaptador instalado `@tanstack/ai-openai 0.25.1` pasa esas opciones al cliente `openai 7.72.0`, que delega en `fetch`. La ruta de investigación usa `fetch` directamente sin fijar `redirect`. El cliente original no queda cubierto por el rechazo de redirecciones del panel. Node sigue la política general de Fetch cuando no se especifica otra. Antes de modificar la instalación, la propuesta es configurar `fetchOptions.redirect = 'error'` en el adaptador de chat y `redirect: 'error'` en las llamadas directas relevantes, con una regresión que acredite que no se sigue la redirección. [Estándar Fetch](https://fetch.spec.whatwg.org/#http-redirect-fetch).

- El panel pide confirmación siempre que haya un servidor propio. El supervisor no consulta el estado de tareas internas para decidir si muestra ese aviso.
- Un modelo por Dot puede prevalecer sobre el global. Confirmar el proceso y recibir una finalización sintética no valida herramientas, agentes, streaming de un proveedor real ni calidad del modelo.
- La comprobación de DPAPI se hizo con la cuenta Windows de la sesión. La prueba entre cuentas queda fuera del entorno disponible.
- Se conservan las limitaciones de WebView2 observadas con rutas largas y la separación de sesión verificada en Fase 3.1. El panel no depende de las cookies del visor.
- Hybrid y Laya corresponden a la Fase 5. La integración debería verificar el catálogo y el identificador efectivo, el ciclo de herramientas, los fallos y la identidad de los procesos autorizados antes de incorporar el arranque automático. Sigue pendiente la aprobación.

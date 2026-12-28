# OpenDots Desktop · Fase 3 · 27 de diciembre de 2026

Implementación en feat/opendots-desktop sobre 5edde50. [Guía](../../apps/opendots-desktop/README.md) · [Arquitectura](../../apps/opendots-desktop/ARCHITECTURE.md)

## Implementación

La instalación guardada inicia el supervisor automáticamente. La pantalla local de inicio indica el estado, permite reintentar y ofrece la compilación si faltan los artefactos. El visor principal carga los archivos originales desde el origen verificado. Rust retira el visor si se pierde la escucha. La configuración queda en una ventana separada que se abre desde el menú nativo.

Se conservan el Job Object, el bloqueo por AppData y la inyección de modelo al proceso. La ventana remota queda fuera de las capacidades de Tauri. Su perfil WebView2 es independiente por instalación. Los enlaces HTTP(S) abiertos mediante gesto se derivan al navegador del sistema. La autorización HTTP de OpenDots sigue a cargo del servidor original.

## Recursos y aislamiento

La primera comprobación de la unidad I mostró cuatro muestras con 0 % de inactividad y una cola de 8–9. Se aplazó la compilación mientras se trabajaba en el código. Antes de compilar se observaron tres muestras consecutivas con 99 % de inactividad, cola 0 y unos 3,1 GiB de RAM libre. Se reutilizaron el caché Cargo, los artefactos de compilación y el dist de la copia aislada de OpenDots. La compilación se ejecutó offline y con un trabajo.

Se usaron Node 24.24.0 y npm 11.21.3 de fnm. El ensayo real conservó la copia OpenDots 2f2884d, la base aislada y un AppData nuevo. Una sonda de arranque en la pantalla de inicio registró 35,0 MiB de conjunto de trabajo del lanzador y 602,7 MiB sumados para 13 procesos del árbol. La suma puede contar memoria compartida más de una vez y no representa el consumo estable del visor final.

## Evidencia y cobertura

| Verificación | Evidencia |
|---|---|
| Regresión del supervisor | Pasaron 15 pruebas Rust y 3 de Node, además del ensayo separado de producción aislada. Cubren arranque, puerto, identidad, duplicados, timeout, cierre de procesos, persistencia e inyección. |
| OpenDots aislado | El ejecutable recuperó la ruta guardada y arrancó automáticamente el servidor de producción. El registro confirmó el PID en loopback. |
| Autorización original | GET /api/workspace devolvió 401 sin token y 200 con un bearer sintético. El workspace autorizado devolvió cero conversaciones. |
| Cierre | Cerrar la pantalla de inicio en la primera ejecución aislada registró salida del árbol por Ctrl+C. Se liberó el puerto antes de recompilar. |
| Origen, aislamiento y enlaces | Pruebas automatizadas de origen exacto, perfiles distintos por instalación y destinos HTTP(S) sin credenciales. La denegación de IPC desde el visor y la apertura en el navegador requieren comprobación gráfica. |
| Transporte sintético | Un proceso local de prueba devolvió 401 y 200 con un bearer sintético, dos tipos de cookie, dos fragmentos SSE y una trama WebSocket RFC 6455. Este ensayo comprueba los endpoints del fixture. |
| Integridad | Los SHA-256 de los archivos .env original y aislado conservaron sus valores. |

## Prueba gráfica interrumpida

En las primeras aperturas se observó la pantalla de inicio y el servidor confirmado, pero la transición al visor quedó pendiente de mostrarse. Durante la segunda apertura la automatización gráfica se detuvo con Escape. Se ajustó la creación de ventanas dinámicas para ejecutarla fuera del manejador de eventos de Windows y se desligó su visibilidad de la notificación de carga del visor oculto. El ejecutable final requiere una nueva verificación gráfica de esa transición.

Siguen pendientes las capturas, navegación y maximización del visor original, comportamiento del token tras reabrir, cookies y almacenamiento WebView2 entre sesiones, denegación de IPC en el visor, destino externo y recuperación visible tras una caída. Las pruebas de SSE y WebSocket con CopilotKit Intelligence requieren un servicio autorizado. El fixture local separa esa comprobación del transporte en WebView2.

## Reproducción

Ejecutá npm test y el comando de compilación de la guía. Para preparar los controles gráficos de transporte y recuperación, ejecutá el script phase3-test-fixture.mjs en el directorio tests con Node 24. El script devuelve la instalación sintética y su AppData. Usá ese AppData para abrir el ejecutable y comprobá que se muestra «Fixture local WebView2» antes de usar los controles. Para el ensayo de la interfaz original, reutilizá el dist aislado de la Fase 2.

En la Fase 4 conviene conservar el contrato de perfiles temporales, añadir almacenamiento de claves por usuario mediante DPAPI y validar el cambio de proveedor con el reinicio y la recuperación del perfil anterior.

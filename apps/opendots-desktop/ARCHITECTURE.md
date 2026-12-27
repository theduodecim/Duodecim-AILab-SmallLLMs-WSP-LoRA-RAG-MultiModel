# Arquitectura de OpenDots Desktop

## Fase 1

Tauri 2 aloja una ventana local de configuración en WebView2. El frontend estático presenta el estado que devuelve Rust. La capacidad setup expone a esa ventana los comandos declarados en el manifiesto. El filtro de navegación solo permite su origen local y la ventana rechaza pop-ups. La futura ventana de OpenDots tendrá una política propia y quedará fuera de esa capacidad.

- **Selección.** El diálogo nativo de Windows elige la carpeta u ofrece un node.exe manual. Rust mantiene la selección provisional y valida la identidad básica con package.json y la estructura de fuente o distribución.
- **Detección.** El diagnóstico busca Node en la sesión fnm, sus directorios de versiones, sus enlaces multishell y PATH. Comprueba su versión y los archivos de npm asociados. Seleccionar Node manualmente limita la búsqueda a ese ejecutable.
- **Inspección.** Node ejecuta un script fijo y parsea .env mediante util.parseEnv. El script entrega estados de configuración, el puerto y la ruta de SQLite para que Rust compruebe su presencia dentro de la instalación. Las credenciales de los servicios no se devuelven en el reporte. Disponibilidad de scripts, paquetes y servicios se informa por separado.
- **Persistencia.** El estado vive en LocalAppData. Se escribe un archivo temporal en el mismo directorio y se reemplaza settings.json al completar el guardado. WebView2 almacena los datos de la ventana local en webview-setup.

## Fase 2

1. Rust acepta una solicitud de arranque por vez y conserva el archivo launcher.lock abierto en modo exclusivo por directorio de datos. Un segundo ejecutable con el mismo directorio sale sin iniciar otro servidor.
2. El supervisor resuelve Node y npm por ruta absoluta. Usa el puerto efectivo, comprueba TCP IPv4 y ejecuta el script start de producción compatible. Ante una compilación autorizada, ejecuta primero npm run build con las dependencias disponibles. Un marcador dentro de dist evita dar por terminada una compilación interrumpida o fallida.
3. Windows asigna cada árbol de npm a un Job Object durante CreateProcessW. La escucha propia se verifica por PID, pertenencia al Job Object, ejecutable Node y coincidencia byte a byte entre GET / y dist/client/index.html. Un puerto en conflicto aparece como error. La comprobación HTTP está acotada a loopback. [Atributos de proceso en Windows](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute)
4. Para reconocer una instancia externa se exige el Node resuelto, la ruta absoluta del servidor compilado en la línea de comandos y la coincidencia de la interfaz. Una línea relativa, una escucha en todas las interfaces o una identidad incompleta se informa como conflicto. El supervisor conserva los procesos externos sin intervenirlos.
5. El cierre solicita Ctrl+C solo en la consola privada del árbol propio tras comprobar sus integrantes. Si la señal no está disponible o el árbol sigue activo al vencer el plazo, se cierra el Job Object. Al terminar forzosamente el lanzador, Windows cierra su último handle del Job Object y termina los descendientes. [Eventos de consola](https://learn.microsoft.com/en-us/windows/console/generateconsolectrlevent)

Los plazos predeterminados son cinco minutos para compilar, 45 segundos para verificar el arranque y hasta diez segundos para el cierre cooperativo. El servidor iniciado se enlaza a 127.0.0.1. El registro acotado conserva transiciones y datos de diagnóstico seleccionados, sin volcar la salida bruta del proceso.

La configuración original conserva la fuente de valores de OpenDots. Un modelo alternativo añade OPENAI_BASE_URL, OPENAI_API_KEY y OPENAI_MODEL exclusivamente al entorno de npm start. No se guardan las credenciales de sesión. El propio OpenDots carga .env y Node da precedencia a los valores heredados. La disponibilidad del proveedor y la validez del modelo en cada Dot son verificaciones posteriores.

## Fases siguientes

| Fase | Entrega |
|---|---|
| 3 | Interfaz original de OpenDots como contenido principal de su WebView2. Validar navegación, sesión, streaming y WebSockets. |
| 4 | Perfiles persistentes y pruebas de proveedor, DPAPI y conmutación con vuelta al perfil anterior. |
| 5 | Perfil Hybrid + Laya, arranque autorizado e integración con el gateway existente. Validar seguridad, ciclo de herramientas y fallos. |
| 6 | Bandeja, activación de la ventana existente al lanzar otra copia, inicio opcional con Windows, notificaciones y preferencias de cierre. |
| 7 | Pruebas complementarias, compilación x64, instalador y evidencia de aceptación. |

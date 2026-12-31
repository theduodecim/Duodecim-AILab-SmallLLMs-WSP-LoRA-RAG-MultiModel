# OpenDots Desktop · fase 2 de distribución · 31 de diciembre de 2026

## Origen de la Preview

Se partió de `1155fbb` y de [CopilotKit/OpenDots en 2f2884dfddc668e0496c0dc22707843fbc6292e7](https://github.com/CopilotKit/OpenDots/commit/2f2884dfddc668e0496c0dc22707843fbc6292e7). El [parche versionado](../../apps/opendots-desktop/patches/opendots-2f2884d-local-threads.patch) modifica nueve archivos y añade dos. La base se comprobó con los identificadores de Git y `git apply --check`. Se excluyen cambios que existan solo en otra PC.

El [script de preparación](../../apps/opendots-desktop/scripts/prepare-managed.ps1) usa un directorio temporal limpio en CI, instala con el lockfile de origen y scripts de instalación desactivados, ejecuta el build y hace otra instalación con `--omit=dev` en el destino. La distribución incluye las licencias MIT de Duodecim y OpenDots, la licencia de Node y los avisos de las dependencias. Para Node 24.24.0 x64 se exige el SHA-256 de [SHASUMS256.txt](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt). Los binarios y las dependencias se generan en CI y quedan fuera de Git.

## Instalación y datos

El [flujo de Windows](../../.github/workflows/opendots-preview.yml) aplica una configuración adicional de Tauri. El NSIS incluye el archivo comprimido y lo extrae con el tar de Windows. El supervisor invoca directamente el Node instalado y el punto de entrada del servidor en un Job Object con entorno restringido. El motor incluido ignora la configuración externa de Node y las variables de un archivo `.env`. Los perfiles de modelo y los servicios opcionales siguen a cargo de Desktop.

La selección del motor incluido es explícita. La clave de propietario cifrada por DPAPI se guarda con la selección y solo se entrega al proceso del motor incluido. La carpeta de SQLite es estable e independiente de la versión. La desinstalación conserva AppData. Los perfiles externos mantienen su configuración anterior. No se trasladan bases de otras instalaciones.

## Verificación

En Cloud Linux se compiló la revisión parcheada y se probó la distribución de producción con inferencia simulada. Se verificaron el bloqueo de otra instancia, la autorización, la lectura permitida y denegada de páginas, la recuperación tras interrupción y la integridad de SQLite. El simulador se actualizó para las dos herramientas web ya declaradas y el argumento nullable `title`. La prueba bloquea accesos de red ajenos al proveedor simulado. Pasaron las siete pruebas de Node del lanzador y una comprobación de la interfaz en Chromium con IPC simulado, con y sin la opción incluida.

El [ensayo del instalador](../../apps/opendots-desktop/tests/installed.ps1) comprueba los recursos instalados, ejecuta las pruebas locales de hilos con el Node incluido y utiliza un ejecutable de prueba de Rust junto al programa para comprobar el supervisor y su cierre. El ejecutable de prueba no forma parte del NSIS.

En el primer intento de Windows se aprobaron las 22 pruebas de Rust habilitadas y las siete de Node. Se compiló el backend y se instalaron 843 paquetes de producción. El escritor de archivos de Windows Server 2022 se cerró con `0xC0000005` al comprimirlos. El [script de compresión](../../apps/opendots-desktop/scripts/archive-managed.cjs) utiliza el módulo tar que ya incluye el npm verificado. En Cloud se recorrió el archivo de prueba completo de 85.781 entradas.

## Límites

La distribución es experimental y carece de firma Authenticode. Quedan fuera de esta fase la migración desde una instalación anterior, la aceptación gráfica del visor y la prueba de instalación sin WebView2. No se distribuyen credenciales, modelos, llama-server ni entornos Python. La prueba con Hybrid + Laya reales requiere esos recursos. No hay publicación en Releases.

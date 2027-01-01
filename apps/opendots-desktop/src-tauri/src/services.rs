use crate::{identity::{self, Port}, process::{Managed, Process}, runtime, settings};
use serde::{Deserialize, Serialize};
use std::{
    ffi::OsString, fs, io::{BufRead, BufReader, Read, Write},
    net::TcpStream, path::{Path, PathBuf}, sync::atomic::{AtomicBool, Ordering},
    thread, time::{Duration, Instant},
};
use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};

const ENGINE_PORT: u16 = 8093;
const GATEWAY_PORT: u16 = 8092;
const CATALOG_MODEL: &str = "duodecim-hybrid-laya";

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct LaunchPreferences {
    pub local_threads: bool,
    pub local_openbot: bool,
    pub services: Option<Paths>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Paths {
    artifact_root: PathBuf,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    gateway_root: Option<PathBuf>,
}

pub(crate) fn read_preferences(file: &Path) -> Result<LaunchPreferences, String> {
    match fs::read(file) {
        Ok(data) => serde_json::from_slice(&data)
            .map_err(|_| "La configuración de conversaciones y servicios no se pudo leer.".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(LaunchPreferences::default()),
        Err(_) => Err("No se pudo leer la configuración de conversaciones y servicios.".into()),
    }
}

pub(crate) fn save_preferences(file: &Path, mut preferences: LaunchPreferences) -> Result<(), String> {
    if let Some(paths) = &mut preferences.services {
        paths.artifact_root = configured_root(&paths.artifact_root)?;
        if let Some(root) = &mut paths.gateway_root {
            *root = configured_root(root)?;
        }
        gateway_location(paths.gateway_root.as_deref())?;
    }
    settings::save(file, &preferences).map_err(|_| "No se pudo guardar la configuración de arranque.".into())
}

fn configured_root(path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() {
        return Err("Ingresá rutas absolutas para los servicios locales.".into());
    }
    dunce::canonicalize(path).ok().filter(|path| path.is_dir())
        .ok_or_else(|| "No se encontró una de las carpetas de servicios locales.".into())
}

fn file(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let path = dunce::canonicalize(root.join(relative))
        .map_err(|_| format!("Falta el archivo local requerido: {relative}."))?;
    if !path.is_file() || !path.starts_with(root) {
        return Err(format!("El archivo local no pertenece a la carpeta configurada: {relative}."));
    }
    Ok(path)
}

fn gateway_location(override_root: Option<&Path>) -> Result<(PathBuf, PathBuf), String> {
    const ENTRY: &str = "apps/duodecim-agent-lab/gateway_managed.py";
    let root = match override_root {
        Some(root) => configured_root(root)?,
        None => {
            let executable = std::env::current_exe()
                .map_err(|_| "No se pudo localizar el ejecutable de OpenDots Desktop.")?;
            let parent = executable.parent().ok_or("No se encontró la carpeta de OpenDots Desktop.")?;
            configured_root(parent)?
        }
    };
    let entry = file(&root, ENTRY).map_err(|error| {
        if override_root.is_none() {
            "Falta el gateway incluido. Abrí la versión instalada o elegí un árbol con el gateway.".to_owned()
        } else {
            error
        }
    })?;
    Ok((root, entry))
}

pub(crate) fn session_key() -> Result<String, String> {
    let mut bytes = [0_u8; 32];
    unsafe { BCryptGenRandom(None, &mut bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) }
        .ok().map_err(|_| "Windows no pudo generar una credencial de sesión.")?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

#[derive(Clone, Copy)]
pub(crate) enum Stage {
    HybridStarting,
    GatewayStarting,
    Ready,
}

pub(crate) struct Services {
    gateway: Managed,
    engine: Managed,
    gateway_key: String,
    gateway_pid: u32,
    engine_pid: u32,
}

fn isolated_environment() -> Vec<(&'static str, OsString)> {
    [
        ("PYTHONUTF8", "1".into()),
        ("PYTHONDONTWRITEBYTECODE", "1".into()),
        ("HF_HUB_OFFLINE", "1".into()),
        ("TRANSFORMERS_OFFLINE", "1".into()),
    ].into()
}

impl Services {
    pub(crate) fn start(
        paths: &Paths, cancel: &AtomicBool, status: impl Fn(Stage, &str),
    ) -> Result<Option<Self>, String> {
        let artifacts = configured_root(&paths.artifact_root)?;
        let (code, gateway_entry) = gateway_location(paths.gateway_root.as_deref())?;
        let launch_python = file(&artifacts, ".venv/Scripts/python.exe")?;
        let gateway_python = file(&artifacts, "apps/duodecim-agent-lab/.venv/Scripts/python.exe")?;
        let launcher = file(&artifacts, "next_lab/launch.py")?;
        let engine_image = file(&artifacts, "engines/llama.cpp/llama-server.exe")?;
        file(&artifacts, "models/DuodecimModel-Next-Hybrid.gguf")?;
        let checkpoint = artifacts.join("models/laya-multilingual-d271d5625fc09acfb6e28398584275fdbec9134f");
        if !checkpoint.is_dir() {
            return Err("Falta el checkpoint local fijado de Laya Open.".into());
        }
        for port in [8091, GATEWAY_PORT, ENGINE_PORT] {
            if identity::port_state(port).ok() != Some(Port::Free) {
                return Err(format!("Puerto {port} ocupado. Se conservó el proceso existente."));
            }
        }
        ensure_no_llama()?;
        let backend_key = session_key()?;
        let gateway_key = session_key()?;
        status(Stage::HybridStarting, "Iniciando Hybrid en 8093 con chat y embeddings.");
        let mut engine_env = isolated_environment();
        engine_env.extend([
            ("LLAMA_API_KEY", backend_key.clone().into()),
            ("LLAMA_ARG_UI", "false".into()),
            ("LLAMA_ARG_CORS_ORIGINS", "localhost".into()),
            ("LLAMA_ARG_ENDPOINT_SLOTS", "false".into()),
        ]);
        let engine = Managed::start_isolated(&launch_python, &[
            launcher.as_os_str(), "--variant".as_ref(), "Hybrid".as_ref(),
            "--studio".as_ref(), "--embeddings".as_ref(), "--port".as_ref(), "8093".as_ref(),
        ], &artifacts, &engine_env).map_err(|_| "Windows no pudo iniciar Hybrid en su Job Object.")?;
        let Some(engine_pid) = wait_for_listener(&engine, ENGINE_PORT, Some(&engine_image), cancel, || {
            response_status(ENGINE_PORT, "/health", None).ok() == Some(200)
        })? else { return Ok(None) };
        status(Stage::GatewayStarting, "Iniciando el gateway autenticado y Laya Open en 8092.");
        let mut gateway_env = isolated_environment();
        gateway_env.extend([
            ("DUODECIM_HYBRID_TOKEN", backend_key.into()),
            ("DUODECIM_GATEWAY_TOKEN", gateway_key.clone().into()),
        ]);
        let gateway = Managed::start_isolated(&gateway_python, &[
            gateway_entry.as_os_str(), "--checkpoint".as_ref(), checkpoint.as_os_str(),
            "--semantic-context".as_ref(),
        ], &code, &gateway_env).map_err(|_| "Windows no pudo iniciar el gateway en su Job Object.")?;
        let Some(gateway_pid) = wait_for_listener(&gateway, GATEWAY_PORT, None, cancel, || {
            response_status(GATEWAY_PORT, "/v1/models", None).ok() == Some(401)
                && response_status(GATEWAY_PORT, "/v1/models", Some(&gateway_key)).ok() == Some(200)
        })? else { return Ok(None) };
        status(Stage::Ready, "Hybrid y el gateway autenticado están disponibles.");
        Ok(Some(Self { gateway, engine, gateway_key, engine_pid, gateway_pid }))
    }

    pub(crate) fn model(&self) -> crate::supervisor::ModelEnvironment {
        crate::supervisor::ModelEnvironment {
            base_url: "http://127.0.0.1:8092/v1".into(),
            api_key: self.gateway_key.clone(),
            model: CATALOG_MODEL.into(),
        }
    }

    pub(crate) fn available(&self) -> bool {
        self.gateway.process.exited().is_none() && self.engine.process.exited().is_none()
            && identity::port_state(GATEWAY_PORT).ok() == Some(Port::Loopback(self.gateway_pid))
            && identity::port_state(ENGINE_PORT).ok() == Some(Port::Loopback(self.engine_pid))
    }

    pub(crate) fn close(mut self) {
        self.gateway.terminate();
        self.engine.close_controller_input();
        let until = Instant::now() + Duration::from_secs(3);
        while (!self.gateway.empty() || !self.engine.empty()) && Instant::now() < until {
            thread::sleep(Duration::from_millis(40));
        }
        if !self.engine.empty() {
            self.engine.terminate();
        }
    }
}

fn ensure_no_llama() -> Result<(), String> {
    let windows = std::env::var_os("SystemRoot")
        .map(PathBuf::from).ok_or("No se encontró el directorio de Windows.")?;
    let powershell = windows.join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let existing = runtime::probe(&powershell, &[
        "-NoProfile".as_ref(), "-NonInteractive".as_ref(), "-Command".as_ref(),
        "if (Get-Process -Name llama-server -ErrorAction SilentlyContinue) { 'running' }".as_ref(),
    ]).map_err(|_| "No se pudo comprobar si llama.cpp ya estaba en ejecución.")?;
    if !existing.trim().is_empty() {
        return Err("Ya hay una instancia de llama.cpp en ejecución. Se conservó el proceso existente.".into());
    }
    Ok(())
}

fn wait_for_listener(
    job: &Managed, port: u16, image: Option<&Path>, cancel: &AtomicBool, ready: impl Fn() -> bool,
) -> Result<Option<u32>, String> {
    let deadline = Instant::now() + Duration::from_secs(75);
    while Instant::now() < deadline {
        if cancel.load(Ordering::Acquire) { return Ok(None); }
        if let Some(code) = job.process.exited() {
            return Err(format!("El servicio local de {port} salió con código {code}."));
        }
        match identity::port_state(port).map_err(|_| format!("No se pudo consultar el puerto {port}."))? {
            Port::Loopback(pid) => {
                let process = Process::open(pid).map_err(|_| format!("No se pudo verificar el dueño de {port}."))?;
                if !job.contains(&process) || image.is_some_and(|path| process.image().as_deref() != Some(path)) {
                    return Err(format!("Escucha ajena en el puerto {port}."));
                }
                if ready() && process.exited().is_none()
                    && identity::port_state(port).ok() == Some(Port::Loopback(pid))
                {
                    return Ok(Some(pid));
                }
            }
            Port::Conflict => return Err(format!("El puerto {port} tiene una escucha no verificada.")),
            Port::Free => {}
        }
        thread::sleep(Duration::from_millis(140));
    }
    Err(format!("El servicio de {port} no quedó disponible a tiempo."))
}

fn response_status(port: u16, path: &str, token: Option<&str>) -> std::io::Result<u16> {
    let timeout = Duration::from_millis(900);
    let mut stream = TcpStream::connect_timeout(&identity::address(port), timeout)?;
    stream.set_read_timeout(Some(timeout))?;
    stream.set_write_timeout(Some(timeout))?;
    write!(stream, "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n")?;
    if let Some(token) = token {
        write!(stream, "Authorization: Bearer {token}\r\n")?;
    }
    stream.write_all(b"\r\n")?;
    let mut line = String::new();
    BufReader::new(stream.take(256)).read_line(&mut line)?;
    line.split_ascii_whitespace().nth(1).and_then(|value| value.parse().ok())
        .ok_or_else(|| std::io::Error::other("Respuesta HTTP local inválida"))
}

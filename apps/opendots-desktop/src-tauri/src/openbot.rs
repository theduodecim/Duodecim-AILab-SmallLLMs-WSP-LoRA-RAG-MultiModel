// The bundled Node helper owns only our Compose project. Never forward model,
// owner, MCP or application credentials to Docker.
use crate::{models::dpapi, process::Managed, services::session_key, settings};
use std::{ffi::OsString, fs, path::{Path, PathBuf}, sync::atomic::{AtomicBool, Ordering},
    thread, time::{Duration, Instant}};

type Environment = Vec<(&'static str, OsString)>;
pub struct Local {
    node: PathBuf,
    root: PathBuf,
    env: Environment,
    armed: bool,
}

impl Local {
    pub fn start(node: &Path, root: &Path, data: &Path, server: &mut Environment,
                 cancel: &AtomicBool) -> Result<Self, String> {
        let file = data.join("openbot.dpapi.json");
        let keys: [String; 3] = match fs::read(&file) {
            Ok(raw) => {
                let encrypted: Vec<u8> = serde_json::from_slice(&raw).map_err(|_| "Configuración OpenBot dañada.")?;
                serde_json::from_slice(&dpapi(&encrypted, true)?).map_err(|_| "Claves OpenBot inválidas.")?
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let keys = [format!("od-{}", &session_key()?[..16]), session_key()?, session_key()?];
                let bytes = serde_json::to_vec(&keys).map_err(|_| "Error al generar claves OpenBot.")?;
                settings::save(&file, &dpapi(&bytes, false)?).map_err(|_| "No se pudo guardar OpenBot.")?;
                keys
            }
            Err(_) => return Err("No se pudo abrir la configuración de OpenBot.".into()),
        };
        let local = Self {
            node: node.into(), root: root.join("openbot"), armed: true,
            env: ["COMPUTER_NAMESPACE", "COMPUTER_SUPERVISOR_TOKEN", "COMPUTER_TOKEN"]
                .into_iter().zip(keys.map(OsString::from)).collect(),
        };
        local.run("up", Some(cancel))?;
        server.retain(|(key, _)| !key.starts_with("COMPUTER_"));
        server.extend(local.env.iter().cloned());
        server.push(("COMPUTER_SUPERVISOR_URL", "http://127.0.0.1:4312".into()));
        Ok(local)
    }

    fn run(&self, operation: &str, cancel: Option<&AtomicBool>) -> Result<(), String> {
        let helper = self.root.join("openbot.mjs");
        if !dunce::canonicalize(&helper).is_ok_and(|p| p == helper && p.is_file()) {
            return Err("Falta el asistente incluido de OpenBot.".into());
        }
        let task = Managed::start_isolated(&self.node, &[helper.as_os_str(), operation.as_ref()],
            &self.root, &self.env).map_err(|_| "No se pudo iniciar el asistente de OpenBot.")?;
        let deadline = Instant::now() + Duration::from_secs(if operation == "up" { 1350 } else { 55 });
        loop {
            if let Some(code) = task.process.exited() {
                return match code {
                    0 => Ok(()),
                    11 => Err("Abrí Docker Desktop con contenedores Linux y WSL2, o elegí el modo externo.".into()),
                    12 => Err("Falló la construcción de OpenBot. Revisá Internet, espacio y Compose v2.".into()),
                    _ => Err("Revisá Docker, el puerto 4312 y el estado del supervisor OpenBot.".into()),
                };
            }
            if Instant::now() >= deadline || cancel.is_some_and(|c| c.load(Ordering::Acquire)) {
                task.terminate();
                return Err("Operación OpenBot interrumpida.".into());
            }
            thread::sleep(Duration::from_millis(150));
        }
    }

    pub fn stop(mut self) -> Result<(), String> {
        self.armed = false;
        self.run("stop", None)
    }
}

impl Drop for Local {
    fn drop(&mut self) {
        if self.armed { let _ = self.run("stop", None); }
    }
}

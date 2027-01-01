use crate::{
    identity::{self, Port},
    installation::{self, Production},
    process::{self, Managed, Process},
    services::{self, LaunchPreferences, Services},
    settings::Selection,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::VecDeque,
    ffi::OsString,
    fs::{self, OpenOptions},
    io::Write,
    net::TcpListener,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelEnvironment {
    pub(crate) base_url: String,
    pub(crate) api_key: String,
    pub(crate) model: String,
}

impl ModelEnvironment {
    fn validate(&self) -> Result<(), &'static str> {
        let url = tauri::Url::parse(self.base_url.trim()).map_err(|_| "La Base URL no es válida.")?;
        let local = matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
        if !(url.scheme() == "https" || url.scheme() == "http" && local)
            || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some()
            || url.query().is_some() || url.fragment().is_some()
        {
            return Err("Usá HTTPS o HTTP en loopback, sin credenciales, consulta ni fragmento en la URL.");
        }
        if [&self.base_url, &self.api_key, &self.model].iter().any(|value| {
            value.trim().is_empty() || value.len() > 8192 || value.chars().any(char::is_control)
        }) {
            return Err("Ingresá Base URL, clave y Model ID válidos para este arranque.");
        }
        Ok(())
    }

    fn append_to(self, env: &mut Vec<(&'static str, OsString)>) {
        env.extend([
            ("OPENAI_BASE_URL", self.base_url.trim().into()),
            ("OPENAI_API_KEY", self.api_key.into()),
            ("OPENAI_MODEL", self.model.trim().into()),
        ]);
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Idle,
    Checking,
    Building,
    NeedsBuild,
    Starting,
    Recovering,
    Owned,
    External,
    Stopping,
    Error,
}

#[derive(Clone, Copy, Default, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ServiceStatus {
    #[default]
    Stopped,
    Starting,
    Ready,
    External,
    Failed,
}

#[derive(Clone, Copy, Default, Serialize)]
struct ServiceIndicators {
    opendots: ServiceStatus,
    hybrid: ServiceStatus,
    gateway: ServiceStatus,
}

#[derive(Clone, Serialize)]
pub struct Snapshot {
    pub phase: Phase,
    pub detail: String,
    #[serde(skip)]
    pub(crate) model_revision: Option<u32>,
    pub(crate) managed_inference: bool,
    services: ServiceIndicators,
    port: Option<u16>,
    busy: bool,
    events: VecDeque<String>,
}

struct Session {
    snapshot: Snapshot,
    cancel: Option<Arc<AtomicBool>>,
    verified: Option<VerifiedServer>,
    closed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Endpoint {
    pub installation: PathBuf,
    pub port: u16,
    pid: u32,
}

struct VerifiedServer {
    endpoint: Endpoint,
    process: Arc<Process>,
}

#[derive(Clone)]
pub struct Supervisor {
    log: PathBuf,
    session: Arc<Mutex<Session>>,
    startup_timeout: Duration,
}

impl Supervisor {
    pub fn new(directory: &Path) -> Self {
        Self {
            log: directory.join("supervisor.log"),
            session: Arc::new(Mutex::new(Session {
                snapshot: Snapshot {
                    phase: Phase::Idle,
                    detail: "Listo para iniciar una instalación guardada.".into(),
                    port: None,
                    model_revision: None,
                    managed_inference: false,
                    services: ServiceIndicators::default(),
                    busy: false,
                    events: VecDeque::new(),
                },
                cancel: None,
                verified: None,
                closed: false,
            })),
            startup_timeout: Duration::from_secs(45),
        }
    }

    pub(crate) fn preferences(&self) -> Result<LaunchPreferences, String> {
        services::read_preferences(&self.log.with_file_name("launch-preferences.json"))
    }

    pub(crate) fn save_preferences(&self, preferences: LaunchPreferences) -> Result<(), String> {
        services::save_preferences(&self.log.with_file_name("launch-preferences.json"), preferences)
    }

    pub fn snapshot(&self) -> Snapshot {
        self.session.lock().unwrap().snapshot.clone()
    }

    pub fn endpoint(&self) -> Option<Endpoint> {
        let mut session = self.session.lock().unwrap();
        if !matches!(session.snapshot.phase, Phase::Owned | Phase::External) {
            return None;
        }
        let server = session.verified.as_ref()?;
        let endpoint = &server.endpoint;
        if server.process.exited().is_none()
            && identity::port_state(endpoint.port).ok() == Some(Port::Loopback(endpoint.pid))
        {
            return Some(endpoint.clone());
        }
        if session.snapshot.phase == Phase::External {
            session.verified = None;
            session.snapshot.services.opendots = ServiceStatus::Failed;
            self.record(&mut session.snapshot, Phase::Error, "La instancia externa dejó de estar disponible.");
        }
        None
    }

    pub fn stop(&self) -> bool {
        let session = self.session.lock().unwrap();
        if let Some(cancel) = &session.cancel {
            cancel.store(true, Ordering::Release);
            true
        } else {
            false
        }
    }

    pub fn close(&self) -> bool {
        let mut session = self.session.lock().unwrap();
        session.closed = true;
        if let Some(cancel) = &session.cancel {
            cancel.store(true, Ordering::Release);
            return true;
        }
        false
    }

    pub(crate) fn startup_error(&self, error: String) {
        self.change(Phase::Error, error);
    }

    pub fn active(&self) -> bool {
        self.session.lock().unwrap().cancel.is_some()
    }

    #[cfg(test)]
    pub fn start(
        &self, selection: Selection, build_allowed: bool, model: Option<ModelEnvironment>,
    ) -> Result<(), String> {
        self.start_with_profile(selection, build_allowed, model, None)
    }

    pub(crate) fn start_with_profile(
        &self, selection: Selection, build_allowed: bool, model: Option<ModelEnvironment>,
        revision: Option<u32>,
    ) -> Result<(), String> {
        if let Some(model) = &model {
            model.validate()?;
        }
        let cancel = Arc::new(AtomicBool::new(false));
        {
            let mut session = self.session.lock().unwrap();
            if session.closed {
                return Err("OpenDots Desktop se está cerrando.".into());
            }
            if session.cancel.is_some() {
                return Err("Ya hay un arranque o un servidor administrado.".into());
            }
            session.cancel = Some(Arc::clone(&cancel));
            session.verified = None;
            session.snapshot.busy = true;
            session.snapshot.port = None;
            session.snapshot.model_revision = None;
            session.snapshot.managed_inference = false;
            session.snapshot.services = ServiceIndicators::default();
            self.record(&mut session.snapshot, Phase::Checking, "Comprobando la instalación y el puerto.");
        }
        let worker = self.clone();
        if thread::Builder::new().name("opendots-supervisor".into()).spawn(move || {
            let result = worker.run(&selection, build_allowed, model.clone(), revision, &cancel);
            let retry = {
                let mut session = worker.session.lock().unwrap();
                let retry = result.is_err() && session.verified.is_some() && !cancelled(&cancel);
                if retry {
                    session.verified = None;
                    session.snapshot.managed_inference = false;
                    session.snapshot.services = ServiceIndicators::default();
                    worker.record(&mut session.snapshot, Phase::Recovering,
                        "Un servicio propio se interrumpió. Se realizará un intento de recuperación.");
                }
                retry
            };
            let result = if retry {
                for _ in 0..20 {
                    if cancelled(&cancel) { break; }
                    thread::sleep(Duration::from_millis(100));
                }
                if cancelled(&cancel) { Ok(cancelled_result()) }
                else { worker.run(&selection, false, model, revision, &cancel) }
            } else { result };
            let mut session = worker.session.lock().unwrap();
            session.cancel = None;
            session.snapshot.busy = false;
            session.snapshot.managed_inference = false;
            if !matches!(result, Ok((Phase::External, _))) {
                session.verified = None;
            }
            match result {
                Ok((phase, detail)) => {
                    session.snapshot.services = ServiceIndicators::default();
                    if phase == Phase::External { session.snapshot.services.opendots = ServiceStatus::External; }
                    worker.record(&mut session.snapshot, phase, detail);
                }
                Err(error) => {
                    let services = &mut session.snapshot.services;
                    for status in [&mut services.opendots, &mut services.hybrid, &mut services.gateway] {
                        *status = match status {
                            ServiceStatus::Starting => ServiceStatus::Failed,
                            _ => ServiceStatus::Stopped,
                        };
                    }
                    worker.record(&mut session.snapshot, Phase::Error, error);
                }
            }
        }).is_err() {
            let mut session = self.session.lock().unwrap();
            session.cancel = None;
            session.snapshot.busy = false;
            self.record(&mut session.snapshot, Phase::Error, "No se pudo crear el supervisor.");
            return Err("No se pudo crear el supervisor.".into());
        }
        Ok(())
    }

    fn change(&self, phase: Phase, detail: impl Into<String>) {
        self.record(&mut self.session.lock().unwrap().snapshot, phase, detail);
    }

    fn record(&self, snapshot: &mut Snapshot, phase: Phase, detail: impl Into<String>) {
        let detail = detail.into();
        let time = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
        let line = format!("{time} · {detail}");
        if snapshot.events.len() == 40 {
            snapshot.events.pop_front();
        }
        snapshot.events.push_back(line.clone());
        snapshot.phase = phase;
        snapshot.detail = detail;
        if let Ok(mut file) = OpenOptions::new().create(true).write(true)
            .append(true).open(&self.log)
        {
            if file.metadata().is_ok_and(|metadata| metadata.len() > 128 * 1024) {
                let _ = file.set_len(0);
            }
            let _ = writeln!(file, "{line}");
        }
    }

    fn run(
        &self, selection: &Selection, build_allowed: bool, model: Option<ModelEnvironment>,
        revision: Option<u32>, cancel: &AtomicBool,
    ) -> Result<(Phase, &'static str), String> {
        let mut preferences = self.preferences()?;
        let bundled = selection.bundled_owner.is_some();
        if bundled {
            preferences.local_threads = match std::env::var("OPENDOTS_DESKTOP_MODE").as_deref() {
                Ok("intelligence") => false,
                Ok("local") | Err(std::env::VarError::NotPresent) => true,
                _ => return Err("OPENDOTS_DESKTOP_MODE debe ser local o intelligence.".into()),
            };
        }
        let project = installation::production(selection)?;
        let port = project.port;
        self.session.lock().unwrap().snapshot.port = Some(port);
        let build_marker = project.root.join(installation::BUILD_MARKER);
        if cancelled(cancel) {
            return Ok(cancelled_result());
        }
        match identity::port_state(port).map_err(|_| "No se pudo consultar el puerto local.")? {
            Port::Loopback(pid) => {
                if bundled || preferences.local_threads || preferences.services.is_some() {
                    return Err(format!("Puerto {port} ocupado. La configuración elegida requiere un arranque propio."));
                }
                if let Some((entry, client)) = project.entries() {
                    let client = identity::client_bytes(&client)
                        .map_err(|_| "No se pudo comprobar la interfaz compilada.")?;
                    if let Some(process) = identity::verify_external(pid, port, &project.node.executable, &entry, &client) {
                        if cancelled(cancel) {
                            return Ok(cancelled_result());
                        }
                        let detail = if model.is_some() {
                            "Instancia externa verificada. El modelo indicado requiere un arranque propio."
                        } else {
                            "Instancia externa de OpenDots verificada. Se conserva en ejecución."
                        };
                        self.session.lock().unwrap().verified = Some(VerifiedServer {
                            endpoint: Endpoint { installation: project.root, port, pid },
                            process: Arc::new(process),
                        });
                        return Ok((Phase::External, detail));
                    }
                }
                return Err(format!("Puerto {port} ocupado. No se pudo verificar una instancia de esta instalación."));
            }
            Port::Conflict => return Err(format!("Puerto {port} ocupado fuera de una escucha loopback verificable.")),
            Port::Free => {}
        }
        ensure_available(port)?;
        let npm = project.node.npm_cli();
        let mut env = if bundled {
            vec![("OWNER_TOKEN", crate::bundled::owner(selection)?.into()),
                ("DO_NOT_TRACK", "1".into()), ("COPILOTKIT_TELEMETRY_DISABLED", "1".into())]
        } else {
            process::npm_environment(&project.node.executable)
                .map_err(|_| "No se pudo preparar el entorno de npm.")?
        };
        if project.entries().is_none() || build_marker.exists() {
            if !project.can_build {
                return Err("Faltan los artefactos de producción y esta instalación no ofrece un script de compilación compatible.".into());
            }
            if !build_allowed {
                return Ok((Phase::NeedsBuild, "Falta una compilación de producción. Podés compilar e iniciar OpenDots."));
            }
            if !self.build(&project, &npm, &env, &build_marker, cancel)? {
                return Ok(cancelled_result());
            }
        }
        let (_, client) = project.entries().ok_or("Faltan la interfaz o el servidor compilado.")?;
        let client = identity::client_bytes(&client).map_err(|_| "No se pudo leer la interfaz compilada.")?;
        if cancelled(cancel) {
            return Ok(cancelled_result());
        }
        ensure_available(port)?;
        env.extend([
            ("HOST", "127.0.0.1".into()),
            ("PORT", port.to_string().into()),
            ("NODE_ENV", "production".into()),
        ]);
        if bundled {
            // Never inherit arbitrary Node options or credentials from the parent.
            env.push(("OPENDOTS_DESKTOP", "1".into()));
            let integration = |key: &'static str| {
                std::env::var_os(format!("OPENDOTS_DESKTOP_{key}"))
                    .filter(|value| !value.is_empty()).map(|value| (key, value))
            };
            env.extend(["COMPOSIO_API_KEY", "VOICE_API_KEY", "VOICE_MODEL", "VOICE_NAME",
                "COMPUTER_SUPERVISOR_URL", "COMPUTER_SUPERVISOR_TOKEN", "COMPUTER_TOKEN",
                "COMPUTER_NAMESPACE", "BROWSER_URL", "BROWSER_SECRET", "PARALLEL_API_KEY",
                "WEB_SEARCH_PROVIDER", "PAGE_WRITER_DOTS"].into_iter().filter_map(integration));
            if !preferences.local_threads {
                let key = integration("INTELLIGENCE_API_KEY")
                    .ok_or("Configurá OPENDOTS_DESKTOP_INTELLIGENCE_API_KEY antes de activar Intelligence.")?;
                env.push(key);
                env.extend(["SLACK_CHANNEL_NAME", "SLACK_TEAM_ID", "SLACK_USER_IDS", "SLACK_DOT_ID"]
                    .into_iter().filter_map(integration));
                let directory = self.log.parent().ok_or("Falta la carpeta de datos.")?;
                env.push(("DATABASE_PATH", directory.join("threads/bundled/intelligence.sqlite").into_os_string()));
            }
        }
        let openbot = if bundled && preferences.local_openbot {
            self.change(Phase::Building, "Preparando OpenBot con Docker. La primera descarga puede tardar varios minutos.");
            let data = self.log.parent().ok_or("Falta la carpeta de datos.")?;
            Some(crate::openbot::Local::start(&project.node.executable, &project.root, data, &mut env, cancel)?)
        } else { None };
        let mut managed = None;
        if preferences.local_threads {
            let marker = project.root.join("dist/server/server/sqlite-agent-runner.js");
            if !dunce::canonicalize(marker).is_ok_and(|path| path.is_file() && path.starts_with(&project.root)) {
                return Err("La instalación seleccionada requiere el parche compilado de hilos locales.".into());
            }
            let directory = self.log.parent().ok_or("No se encontró el directorio de datos de Desktop.")?;
            // Each installation gets its own pilot database, regardless of inference profile.
            let digest = <sha2::Sha256 as sha2::Digest>::digest(project.root.as_os_str().as_encoded_bytes());
            let hex: String = digest.iter().map(|byte| format!("{byte:02x}")).collect();
            let namespace = if bundled { "bundled".to_owned() } else { hex };
            let local_db = directory.join("threads").join(namespace).join("pilot.sqlite");
            env.extend([
                ("OPENDOTS_CONVERSATIONS", "local".into()),
                ("OPENDOTS_LOCAL_DATABASE_PATH", local_db.into_os_string()),
            ]);
        } else {
            env.push(("OPENDOTS_CONVERSATIONS", "intelligence".into()));
        }
        if let Some(paths) = &preferences.services {
            managed = Services::start(paths, cancel, |stage, detail| {
                let mut session = self.session.lock().unwrap();
                let (hybrid, gateway) = match stage {
                    services::Stage::HybridStarting => (ServiceStatus::Starting, ServiceStatus::Stopped),
                    services::Stage::GatewayStarting => (ServiceStatus::Ready, ServiceStatus::Starting),
                    services::Stage::Ready => (ServiceStatus::Ready, ServiceStatus::Ready),
                };
                session.snapshot.services.hybrid = hybrid;
                session.snapshot.services.gateway = gateway;
                self.record(&mut session.snapshot, Phase::Starting, detail);
            })?;
            if managed.is_none() { return Ok(cancelled_result()); }
        }
        self.session.lock().unwrap().snapshot.services.opendots = ServiceStatus::Starting;
        if let Some(model) = managed.as_ref().map(Services::model).or(model) {
            model.append_to(&mut env);
        }
        let command = if bundled { "Node incluido" } else { "npm start" };
        self.change(Phase::Starting, format!("Iniciando OpenDots con {command}."));
        let server = if bundled {
            Managed::start_isolated(&project.node.executable, &[installation::SERVER_ENTRY.as_ref()], &project.root, &env)
        } else {
            Managed::start(&project.node.executable, &[npm.as_os_str(), "start".as_ref()], &project.root, &env)
        }.map_err(|error| format!("Windows no pudo iniciar {command} dentro del Job Object ({:#x}).", error.code().0))?;
        drop(env);
        let deadline = Instant::now() + self.startup_timeout;
        let (pid, listener) = loop {
            if cancelled(cancel) {
                self.shutdown(&server, None);
                return Ok(cancelled_result());
            }
            if let Some(code) = server.process.exited() {
                return Err(process_error(command, code, &server));
            }
            match identity::port_state(port).map_err(|_| "No se pudo verificar el propietario del puerto.")? {
                Port::Loopback(pid) => {
                    if let Ok(process) = Process::open(pid) {
                        if !server.contains(&process) {
                            return Err(format!("Otro proceso tomó el puerto {port} durante el arranque."));
                        }
                        if process.image().as_deref() == Some(project.node.executable.as_path())
                            && identity::matches_client(port, &client)
                            && process.exited().is_none()
                            && identity::port_state(port).ok() == Some(Port::Loopback(pid))
                        {
                            break (pid, process);
                        }
                    }
                }
                Port::Conflict => return Err(format!("El puerto {port} entró en conflicto durante el arranque.")),
                Port::Free => {}
            }
            if Instant::now() >= deadline {
                return Err("Se agotó el tiempo de arranque. Se cerró el árbol propio.".into());
            }
            thread::sleep(Duration::from_millis(140));
        };
        let listener = Arc::new(listener);
        {
            let mut session = self.session.lock().unwrap();
            session.verified = Some(VerifiedServer {
                endpoint: Endpoint { installation: project.root, port, pid },
                process: Arc::clone(&listener),
            });
            session.snapshot.managed_inference = managed.is_some();
            session.snapshot.services.opendots = ServiceStatus::Ready;
            session.snapshot.model_revision = if managed.is_some() { None } else { revision };
            self.record(&mut session.snapshot, Phase::Owned,
                format!("OpenDots disponible en 127.0.0.1:{port} (PID {pid})."));
        }
        while !cancelled(cancel) {
            if managed.as_ref().is_some_and(|services| !services.available()) {
                self.shutdown(&server, Some(pid));
                return Err("Un servicio local perdió su escucha verificada. Se cerraron los procesos propios.".into());
            }
            if let Some(code) = listener.exited().or_else(|| server.process.exited()) {
                return Err(process_error("OpenDots", code, &server));
            }
            if identity::port_state(port).ok() != Some(Port::Loopback(pid)) {
                return Err("El servidor propio perdió la escucha local.".into());
            }
            thread::sleep(Duration::from_millis(200));
        }
        self.shutdown(&server, Some(pid));
        if let Some(local) = openbot {
            self.change(Phase::Stopping, "Deteniendo OpenBot y conservando perfiles y archivos.");
            local.stop()?;
        }
        if let Some(services) = managed {
            services.close();
            return Ok((Phase::Idle, "OpenDots, Hybrid y gateway detenidos."));
        }
        Ok((Phase::Idle, "Servidor propio detenido."))
    }

    fn build(
        &self, project: &Production, npm: &Path, env: &[(&str, OsString)], marker: &Path,
        cancel: &AtomicBool,
    ) -> Result<bool, String> {
        self.change(Phase::Building, "Compilando OpenDots con npm run build.");
        let dist = marker.parent().unwrap();
        fs::create_dir_all(dist).map_err(|_| "No se pudo preparar la carpeta dist.")?;
        if !dunce::canonicalize(dist).is_ok_and(|path| path.starts_with(&project.root) && path != project.root) {
            return Err("La carpeta dist queda fuera de la instalación.".into());
        }
        // Never follow a user-provided marker symlink or overwrite it.
        match OpenOptions::new().write(true).create_new(true).open(marker) {
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(_) => return Err("No se pudo registrar la compilación pendiente.".into()),
        }
        let build = Managed::start(&project.node.executable,
            &[npm.as_os_str(), "run".as_ref(), "build".as_ref()], &project.root, env)
            .map_err(|error| format!("Windows no pudo iniciar npm run build dentro del Job Object ({:#x}).", error.code().0))?;
        let deadline = Instant::now() + Duration::from_secs(300);
        loop {
            if cancelled(cancel) {
                self.shutdown(&build, None);
                return Ok(false);
            }
            if let Some(code) = build.process.exited() {
                if code != 0 {
                    return Err(process_error("npm run build", code, &build));
                }
                break;
            }
            if Instant::now() >= deadline {
                return Err("Se agotó el tiempo de compilación. Se cerró el árbol propio.".into());
            }
            thread::sleep(Duration::from_millis(100));
        }
        project.entries().ok_or("npm run build terminó sin generar los artefactos esperados.")?;
        fs::remove_file(marker).map_err(|_| "No se pudo confirmar la compilación en dist.")?;
        Ok(true)
    }

    fn shutdown(&self, process: &Managed, listener: Option<u32>) {
        self.change(Phase::Stopping, "Cerrando el árbol propio de OpenDots.");
        if process.interrupt(listener) {
            let deadline = Instant::now() + Duration::from_secs(10);
            while !process.empty() && Instant::now() < deadline {
                thread::sleep(Duration::from_millis(80));
            }
            if process.empty() {
                self.change(Phase::Stopping, "El árbol propio salió tras recibir Ctrl+C.");
                return;
            }
        }
        process.terminate();
        let deadline = Instant::now() + Duration::from_secs(2);
        while !process.empty() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
        self.change(Phase::Stopping, "Se aplicó el cierre del Job Object propio.");
    }
}

fn cancelled(cancel: &AtomicBool) -> bool {
    cancel.load(Ordering::Acquire)
}

fn cancelled_result() -> (Phase, &'static str) {
    (Phase::Idle, "Arranque cancelado.")
}

fn ensure_available(port: u16) -> Result<(), String> {
    if identity::port_state(port).ok() != Some(Port::Free) || TcpListener::bind(identity::address(port)).is_err() {
        return Err(format!("El puerto {port} no está disponible para OpenDots."));
    }
    Ok(())
}

fn process_error(command: &str, code: u32, process: &Managed) -> String {
    let clue = process.clue().unwrap_or("Revisá los requisitos y el estado de la instalación.");
    format!("{command} salió con código {code}. {clue}")
}

#[cfg(test)]
#[path = "supervisor_tests.rs"]
mod tests;

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop;
mod identity;
mod installation;
mod model_probe;
mod models;
mod picker;
mod process;
mod runtime;
mod settings;
mod services;
mod supervisor;

use installation::Report;
use serde::Serialize;
use settings::Selection;
use std::{
    env, fs::{self, OpenOptions}, os::windows::fs::OpenOptionsExt, path::PathBuf,
    sync::{atomic::{AtomicBool, Ordering}, Mutex}, thread, time::Duration,
};
use models::{Destination, Draft, Models};
use supervisor::{Snapshot, Supervisor};
use tauri::{AppHandle, Manager, RunEvent, State, WebviewWindow};
use windows::Win32::Foundation::HWND;

struct SetupState {
    file: PathBuf,
    setup: Mutex<Setup>,
}

struct Setup {
    draft: Option<Selection>,
    saved: Option<Selection>,
    warning: Option<&'static str>,
}

#[derive(Serialize)]
struct SetupView {
    report: Option<Report>,
    saved: bool,
    warning: Option<&'static str>,
}

#[tauri::command]
async fn inspect_setup(state: State<'_, SetupState>) -> Result<SetupView, String> {
    let (draft, saved, warning) = {
        let setup = state
            .setup
            .lock()
            .map_err(|_| "No se pudo acceder a la configuración.")?;
        (
            setup.draft.clone(),
            setup.draft.is_some() && setup.saved == setup.draft,
            setup.warning,
        )
    };
    let report =
        tauri::async_runtime::spawn_blocking(move || draft.as_ref().map(installation::inspect))
            .await
            .map_err(|_| "No se pudo completar el diagnóstico.")?;
    Ok(SetupView {
        report,
        saved,
        warning,
    })
}

#[tauri::command]
fn choose_installation(window: WebviewWindow, state: State<'_, SetupState>) -> Result<bool, String> {
    let initial = state
        .setup
        .lock()
        .map_err(|_| "No se pudo acceder a la configuración.")?
        .draft
        .as_ref()
        .map(|draft| draft.installation.clone());
    let owner = window
        .hwnd()
        .map_err(|_| "No se encontró la ventana de configuración.")?;
    let chosen = picker::select(HWND(owner.0), picker::Pick::Installation, initial.as_deref())
        .map_err(|_| "No se pudo abrir el selector de carpetas.")?;
    if let Some(installation) = chosen {
        let mut setup = state
            .setup
            .lock()
            .map_err(|_| "No se pudo acceder a la configuración.")?;
        let node_override = setup.draft.as_ref().and_then(|draft| draft.node_override.clone());
        setup.draft = Some(Selection {
            installation,
            node_override,
        });
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn choose_node(window: WebviewWindow, state: State<'_, SetupState>) -> Result<bool, String> {
    let initial = state
        .setup
        .lock()
        .map_err(|_| "No se pudo acceder a la configuración.")?
        .draft
        .as_ref()
        .and_then(|draft| draft.node_override.clone());
    let owner = window
        .hwnd()
        .map_err(|_| "No se encontró la ventana de configuración.")?;
    let chosen = picker::select(
        HWND(owner.0),
        picker::Pick::Node,
        initial.as_deref().and_then(std::path::Path::parent),
    )
    .map_err(|_| "No se pudo abrir el selector de archivos.")?;
    let Some(path) = chosen else {
        return Ok(false);
    };
    let expected_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case("node.exe"));
    if !expected_name {
        return Err("Seleccioná un archivo node.exe.".to_owned());
    }
    let mut setup = state
        .setup
        .lock()
        .map_err(|_| "No se pudo acceder a la configuración.")?;
    let draft = setup.draft.as_mut().ok_or("Seleccioná primero la instalación.")?;
    draft.node_override = Some(path);
    Ok(true)
}

#[tauri::command]
fn use_automatic_node(state: State<'_, SetupState>) -> Result<(), String> {
    let mut setup = state
        .setup
        .lock()
        .map_err(|_| "No se pudo acceder a la configuración.")?;
    let draft = setup.draft.as_mut().ok_or("Seleccioná primero la instalación.")?;
    draft.node_override = None;
    Ok(())
}

#[tauri::command]
fn save_setup(state: State<'_, SetupState>, supervisor: State<'_, Supervisor>, models: State<'_, Models>) -> Result<(), String> {
    let _operation = models.lock_operation()?;
    if supervisor.active() {
        return Err("Detené el servidor propio antes de cambiar la instalación.".into());
    }
    let mut setup = state
        .setup
        .lock()
        .map_err(|_| "No se pudo acceder a la configuración.")?;
    let mut selection = setup
        .draft
        .clone()
        .ok_or("Seleccioná primero la instalación.")?;
    selection.installation = installation::recognized_root(&selection.installation)
        .ok_or("La carpeta ya no se reconoce como una instalación de OpenDots.")?;
    settings::save(&state.file, &selection)
        .map_err(|_| "No se pudo guardar la configuración local.")?;
    setup.draft = Some(selection.clone());
    setup.saved = Some(selection);
    setup.warning = None;
    Ok(())
}

#[tauri::command]
fn start_server(
    app: AppHandle,
    state: State<'_, SetupState>, supervisor: State<'_, Supervisor>,
    models: State<'_, Models>, build_allowed: bool,
) -> Result<(), String> {
    let selection = saved_selection(&state)?;
    models.start(&supervisor, selection, build_allowed)?;
    schedule_launching(app)
}

fn saved_selection(state: &SetupState) -> Result<Selection, String> {
    let setup = state.setup.lock().map_err(|_| "No se pudo acceder a la configuración.")?;
    setup.saved.as_ref().filter(|_| setup.saved == setup.draft).cloned()
        .ok_or("Guardá la instalación antes de iniciar.".to_owned())
}

fn schedule_launching(app: AppHandle) -> Result<(), String> {
    thread::Builder::new().name("opendots-window".into()).spawn(move || {
        let _ = desktop::launching(&app);
    }).map(|_| ()).map_err(|_| "No se pudo mostrar el estado de inicio.".to_owned())
}

#[tauri::command]
fn stop_server(supervisor: State<'_, Supervisor>, models: State<'_, Models>) -> Result<(), String> {
    let _operation = models.lock_operation()?;
    supervisor.stop();
    Ok(())
}

#[tauri::command]
fn server_status(supervisor: State<'_, Supervisor>) -> Snapshot {
    supervisor.snapshot()
}

#[derive(Serialize)]
struct LaunchStatus {
    phase: supervisor::Phase,
    detail: String,
    view_error: bool,
}

#[tauri::command]
fn launch_status(supervisor: State<'_, Supervisor>, desktop: State<'_, desktop::Desktop>) -> LaunchStatus {
    let status = supervisor.snapshot();
    let error = desktop.view_error();
    LaunchStatus {
        phase: status.phase,
        detail: error.map_or(status.detail, str::to_owned),
        view_error: error.is_some(),
    }
}

#[tauri::command]
fn retry_server(
    app: AppHandle, state: State<'_, SetupState>, supervisor: State<'_, Supervisor>,
    models: State<'_, Models>, build_allowed: bool,
) -> Result<(), String> {
    if let Some(endpoint) = supervisor.endpoint() {
        return thread::Builder::new().name("opendots-retry-view".into())
            .spawn(move || desktop::retry_view(&app, endpoint)).map(|_| ())
            .map_err(|_| "No se pudo reabrir la interfaz.".to_owned());
    }
    models.start(&supervisor, saved_selection(&state)?, build_allowed)?;
    schedule_launching(app)
}

#[tauri::command]
fn show_settings(app: AppHandle) -> Result<(), String> {
    thread::Builder::new().name("opendots-settings".into())
        .spawn(move || { let _ = desktop::show_setup(&app); }).map(|_| ())
        .map_err(|_| "No se pudo abrir la configuración.".to_owned())
}

#[tauri::command]
fn model_profiles(models: State<'_, Models>, supervisor: State<'_, Supervisor>) -> Result<models::View, String> {
    models.view(&supervisor)
}

#[tauri::command]
fn save_model_profile(models: State<'_, Models>, draft: Draft) -> Result<u32, String> {
    models.save(draft)
}

#[tauri::command]
fn delete_model_profile(models: State<'_, Models>, id: u32) -> Result<(), String> {
    models.delete(id)
}

#[tauri::command]
async fn probe_model_profile(app: AppHandle, draft: Draft, inference: bool) -> Result<model_probe::ResultView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let models = app.state::<Models>();
        let _probe = models.probe.try_lock().map_err(|_| "Ya hay una comprobación en curso.")?;
        let (base, key, model) = models.probe_input(&draft, inference)?;
        let preferred = app.state::<SetupState>().setup.lock().map_err(|_| "No se pudo leer la instalación.")?
            .draft.as_ref().and_then(|selection| selection.node_override.clone());
        let requirement = semver::VersionReq::parse(">=24.0.0").expect("static Node requirement");
        let node = runtime::discover(preferred.as_deref(), &requirement)
            .ok_or("Para comprobar proveedores se necesita Node 24 o posterior.")?;
        model_probe::run(&node.executable, &base, &key, &model, inference)
    }).await.map_err(|_| "La comprobación no pudo completarse.")?
}

#[tauri::command]
async fn apply_model_profile(
    app: AppHandle, destination: Destination, confirmed: bool, build_allowed: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let selection = saved_selection(&app.state::<SetupState>())?;
        app.state::<Models>().apply(&app.state::<Supervisor>(), selection, destination, confirmed, build_allowed)
    }).await.map_err(|_| "El cambio de perfil no pudo completarse.")?
}

#[tauri::command]
fn launch_preferences(supervisor: State<'_, Supervisor>) -> Result<services::LaunchPreferences, String> {
    supervisor.preferences()
}

#[tauri::command]
fn save_launch_preferences(supervisor: State<'_, Supervisor>, preferences: services::LaunchPreferences) -> Result<(), String> {
    supervisor.save_preferences(preferences)
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let local = env::var_os("LOCALAPPDATA").map(PathBuf::from).filter(|p| p.is_absolute())
        .ok_or_else(|| std::io::Error::other("No se encontró el directorio LocalAppData."))?;
    let directory = local.join("OpenDots Desktop");
    fs::create_dir_all(&directory)?;
    let _instance = match OpenOptions::new().read(true).write(true).create(true)
        .truncate(false).share_mode(0).open(directory.join("launcher.lock"))
    {
        Ok(file) => file,
        Err(error) if error.raw_os_error() == Some(32) => return Ok(()),
        Err(error) => return Err(error.into()),
    };

    let supervisor = Supervisor::new(&directory);
    let on_exit = supervisor.clone();
    let app = tauri::Builder::default()
        .manage(supervisor)
        .manage(Models::new(&directory))
        .manage(desktop::Desktop::new(directory.clone()))
        .invoke_handler(tauri::generate_handler![
            inspect_setup,
            choose_installation,
            choose_node,
            use_automatic_node,
            save_setup,
            start_server,
            stop_server,
            server_status,
            launch_status,
            retry_server,
            model_profiles,
            save_model_profile,
            delete_model_profile,
            probe_model_profile,
            apply_model_profile,
            launch_preferences,
            save_launch_preferences,
            show_settings
        ])
        .setup(move |app| {
            let file = directory.join("settings.json");
            let (mut saved, mut warning) = match settings::load(&file) {
                Ok(saved) => (saved, None),
                Err(_) => (None, Some("No se pudo leer la configuración guardada. Seleccioná una instalación para volver a guardarla.")),
            };
            if saved.as_ref().is_some_and(|selection| installation::recognized_root(&selection.installation).is_none()) {
                warning = Some("La instalación guardada ya no está disponible. Elegí otra carpeta de OpenDots.");
                saved = None;
            }
            let restored = saved.clone();
            app.manage(SetupState {
                file,
                setup: Mutex::new(Setup {
                    draft: saved.clone(),
                    saved,
                    warning,
                }),
            });
            let supervisor = app.state::<Supervisor>().inner().clone();
            if let Some(selection) = restored {
                desktop::show_startup(app.handle())?;
                if let Err(error) = app.state::<Models>().start(&supervisor, selection, false) {
                    supervisor.startup_error(error);
                }
            } else {
                desktop::show_setup(app.handle())?;
            }
            desktop::watch(app.handle().clone(), supervisor);
            Ok(())
        })
        .build(tauri::generate_context!())?;
    let closing = AtomicBool::new(false);
    app.run(move |handle, event| {
        if let RunEvent::WindowEvent { label, event: tauri::WindowEvent::CloseRequested { .. }, .. } = &event {
            if label == desktop::OPENDOTS || label == desktop::STARTUP {
                handle.state::<desktop::Desktop>().quit();
                handle.exit(0);
            }
        }
        if let RunEvent::ExitRequested { api, .. } = event {
            handle.state::<desktop::Desktop>().quit();
            if on_exit.close() {
                api.prevent_exit();
                if !closing.swap(true, Ordering::AcqRel) {
                    let supervisor = on_exit.clone();
                    let handle = handle.clone();
                    thread::spawn(move || {
                        while supervisor.active() {
                            thread::sleep(Duration::from_millis(60));
                        }
                        handle.exit(0);
                    });
                }
            }
        }
    });
    Ok(())
}

fn main() {
    if let Err(error) = run() {
        use windows::{
            core::{w, HSTRING},
            Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR},
        };
        let message = HSTRING::from(format!("No se pudo abrir OpenDots Desktop.\n{error}"));
        unsafe {
            MessageBoxW(None, &message, w!("OpenDots Desktop"), MB_ICONERROR);
        }
    }
}

#[cfg(test)]
mod test_support {
    use std::{
        fs,
        path::{Path, PathBuf},
        sync::atomic::{AtomicUsize, Ordering},
    };

    pub struct Fixture(PathBuf);

    impl Fixture {
        pub fn new() -> Self {
            static NEXT: AtomicUsize = AtomicUsize::new(0);
            loop {
                let number = NEXT.fetch_add(1, Ordering::Relaxed);
                let path = std::env::temp_dir().join(format!("OpenDots Desktop test {}-{number}", std::process::id()));
                match fs::create_dir(&path) {
                    Ok(()) => return Self(path),
                    Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                    Err(error) => panic!("could not create test directory: {error}"),
                }
            }
        }

        pub fn path(&self) -> &Path {
            &self.0
        }

        pub fn write(&self, path: &str, content: &str) {
            let target = self.0.join(path);
            fs::create_dir_all(target.parent().unwrap()).unwrap();
            fs::write(target, content).unwrap();
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}

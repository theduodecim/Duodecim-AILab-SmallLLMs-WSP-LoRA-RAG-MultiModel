#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod identity;
mod installation;
mod picker;
mod process;
mod runtime;
mod settings;
mod supervisor;

use installation::Report;
use serde::Serialize;
use settings::Selection;
use std::{
    env, fs::{self, OpenOptions}, os::windows::fs::OpenOptionsExt, path::PathBuf,
    sync::{atomic::{AtomicBool, Ordering}, Mutex}, thread, time::Duration,
};
use supervisor::{ModelEnvironment, Snapshot, Supervisor};
use tauri::{Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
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
fn save_setup(state: State<'_, SetupState>, supervisor: State<'_, Supervisor>) -> Result<(), String> {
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
    state: State<'_, SetupState>, supervisor: State<'_, Supervisor>,
    build_allowed: bool, model: Option<ModelEnvironment>,
) -> Result<(), String> {
    let setup = state.setup.lock().map_err(|_| "No se pudo acceder a la configuración.")?;
    let selection = setup.saved.as_ref().filter(|_| setup.saved == setup.draft)
        .ok_or("Guardá la instalación antes de iniciar.")?;
    supervisor.start(selection.clone(), build_allowed, model)
}

#[tauri::command]
fn stop_server(supervisor: State<'_, Supervisor>) {
    supervisor.stop();
}

#[tauri::command]
fn server_status(supervisor: State<'_, Supervisor>) -> Snapshot {
    supervisor.snapshot()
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
        .invoke_handler(tauri::generate_handler![
            inspect_setup,
            choose_installation,
            choose_node,
            use_automatic_node,
            save_setup,
            start_server,
            stop_server,
            server_status
        ])
        .setup(move |app| {
            let file = directory.join("settings.json");
            let (saved, warning) = match settings::load(&file) {
                Ok(saved) => (saved, None),
                Err(_) => (None, Some("No se pudo leer la configuración guardada. Seleccioná una instalación para volver a guardarla.")),
            };
            app.manage(SetupState {
                file,
                setup: Mutex::new(Setup {
                    draft: saved.clone(),
                    saved,
                    warning,
                }),
            });
            WebviewWindowBuilder::new(app, "setup", WebviewUrl::App("index.html".into()))
                .title("OpenDots Desktop")
                .data_directory(directory.join("webview-setup"))
                .inner_size(800.0, 700.0)
                .min_inner_size(540.0, 470.0)
                .on_navigation(|url| {
                    url.scheme() == "http" && url.host_str() == Some("tauri.localhost") && url.port().is_none()
                })
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())?;
    let closing = AtomicBool::new(false);
    app.run(move |handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            if on_exit.stop() {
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

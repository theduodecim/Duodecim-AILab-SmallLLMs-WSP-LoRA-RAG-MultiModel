#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use std::{
    env, fs,
    io::{self, BufRead, BufReader},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};
use tauri::{WebviewUrl, WebviewWindowBuilder};

fn start_backend(url: &str, preview: bool) -> io::Result<Child> {
    let config = PathBuf::from(env::var_os("LOCALAPPDATA").unwrap_or_default())
        .join("Duodecim Studio").join("workspace.txt");
    let paths = fs::read_to_string(config).map_err(|_| io::Error::other(
        "Falta la configuración local de Studio. Ejecutá npm run configure en la carpeta de la aplicación."))?;
    let mut lines = paths.lines();
    let node = PathBuf::from(lines.next().unwrap_or_default());
    let workspace = PathBuf::from(lines.next().unwrap_or_default());
    if !node.is_absolute() || !workspace.is_absolute() || !workspace.join("dist/index.html").is_file() {
        return Err(io::Error::other("No se encontró el proyecto compilado. Revisá workspace.txt."));
    }
    let mut child = Command::new(&node)
        .args(["server.mjs", "--desktop"])
        .args(preview.then_some("--preview"))
        .current_dir(workspace)
        .env("STUDIO_DESKTOP_EXE", env::current_exe()?)
        .env("PATH", env::join_paths(node.parent().into_iter().map(PathBuf::from)
            .chain(env::split_paths(&env::var_os("PATH").unwrap_or_default()))).unwrap())
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
    let mut reader = BufReader::new(child.stdout.take().unwrap());
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let mut line = String::new();
        let _ = reader.read_line(&mut line);
        let _ = tx.send(line);
        let _ = io::copy(&mut reader, &mut io::sink());
    });
    // Never load an unrelated listener on the same port.
    let reply = rx.recv_timeout(Duration::from_secs(20)).unwrap_or_default();
    if reply.trim() != format!("Music Lab → {url}") {
        drop(child.stdin.take());
        let _ = child.kill();
        let _ = child.wait();
        return Err(io::Error::other(if reply.starts_with("Puerto ") {
            format!("{} · Cerrá la otra instancia antes de abrir Studio.", reply.trim())
        } else {
            "No se inició el backend. Verificá Node, las dependencias y workspace.txt.".to_string()
        }));
    }
    Ok(child)
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    // Explicit test origin keeps an existing session and its library untouched.
    let preview = env::args_os().any(|arg| arg == "--preview");
    let url = if preview { "http://127.0.0.1:1421" } else { "http://127.0.0.1:1420" };
    let mut backend = start_backend(url, preview)?;
    let result = tauri::Builder::default()
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.parse()?))
                .title(if preview { "Duodecim Studio · Prueba" } else { "Duodecim Studio" })
                .inner_size(1280.0, 850.0)
                .min_inner_size(850.0, 640.0)
                .on_navigation(move |destination| destination.origin().ascii_serialization() == url)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!());
    match result {
        Ok(app) => app.run_return(|_, _| {}),
        Err(error) => return Err(error.into()),
    };
    // EOF propagates to the launcher's owned llama.cpp child, also on abrupt desktop exit.
    drop(backend.stdin.take());
    backend.wait()?;
    Ok(())
}

// Run the picker as a short-lived GUI process. Node receives only its UTF-8 selection.
fn choose_folder() -> windows::core::Result<()> {
    use windows::{
        core::{w, HSTRING, HRESULT},
        Win32::{
            Foundation::ERROR_CANCELLED,
            System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED},
            UI::Shell::{FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName, FOS_PICKFOLDERS, FOS_FORCEFILESYSTEM, SIGDN_FILESYSPATH},
        },
    };
    // COM objects are dropped before leaving the single-threaded apartment.
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let result = (|| -> windows::core::Result<()> {
            let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            dialog.SetOptions(dialog.GetOptions()? | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)?;
            dialog.SetTitle(w!("Duodecim Studio - GP5"))?;
            if let Some(folder) = env::var_os("DUODECIM_FOLDER") {
                let initial: windows::core::Result<IShellItem> = SHCreateItemFromParsingName(&HSTRING::from(folder.as_os_str()), None);
                if let Ok(item) = initial { dialog.SetFolder(&item)?; }
            }
            if let Err(e) = dialog.Show(None) {
                if e.code() == HRESULT::from_win32(ERROR_CANCELLED.0) { return Ok(()); }
                return Err(e);
            }
            let path = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let value = path.to_string();
            CoTaskMemFree(Some(path.0.cast()));
            print!("{}", value?);
            Ok(())
        })();
        CoUninitialize();
        result
    }
}

fn main() {
    if env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--choose-folder")) {
        if choose_folder().is_err() { std::process::exit(1); }
        return;
    }
    if let Err(error) = run() {
        #[link(name = "user32")]
        extern "system" {
            fn MessageBoxW(hwnd: isize, text: *const u16, title: *const u16, flags: u32) -> i32;
        }
        let text: Vec<u16> = error.to_string().encode_utf16().chain([0]).collect();
        let title: Vec<u16> = "Duodecim Studio".encode_utf16().chain([0]).collect();
        // Both buffers are null terminated and live through the synchronous call.
        unsafe { MessageBoxW(0, text.as_ptr(), title.as_ptr(), 0x10); }
    }
}

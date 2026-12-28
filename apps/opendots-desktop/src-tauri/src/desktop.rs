use crate::supervisor::{Endpoint, Supervisor};
use sha2::{Digest, Sha256};
use std::{
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, Mutex},
    thread,
    time::Duration,
};
use tauri::{
    menu::{Menu, MenuItem, Submenu},
    AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use webview2_com::{
    take_pwstr, Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4,
    NewWindowRequestedEventHandler,
};
use windows::{
    core::{w, Interface, BOOL, HSTRING, PCWSTR, PWSTR},
    Win32::{
        System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    },
};

pub const SETUP: &str = "setup";
pub const STARTUP: &str = "startup";
pub const OPENDOTS: &str = "opendots";

pub struct Desktop {
    directory: PathBuf,
    view_error: Mutex<Option<&'static str>>,
    windows: Mutex<()>,
    quitting: AtomicBool,
}

impl Desktop {
    pub fn new(directory: PathBuf) -> Self {
        Self {
            directory,
            view_error: Mutex::new(None),
            windows: Mutex::new(()),
            quitting: AtomicBool::new(false),
        }
    }

    pub fn view_error(&self) -> Option<&'static str> {
        *self.view_error.lock().unwrap()
    }

    pub fn quit(&self) {
        self.quitting.store(true, Ordering::Release);
    }

    fn is_quitting(&self) -> bool {
        self.quitting.load(Ordering::Acquire)
    }

    fn fail_view(&self) {
        *self.view_error.lock().unwrap() = Some("No se pudo abrir la interfaz de OpenDots en WebView2.");
    }

    fn clear_error(&self) {
        *self.view_error.lock().unwrap() = None;
    }
}

pub fn show_setup(app: &AppHandle) -> tauri::Result<()> {
    let desktop = app.state::<Desktop>();
    let _windows = desktop.windows.lock().unwrap();
    if let Some(window) = app.get_webview_window(SETUP) {
        window.show()?;
        return window.set_focus();
    }
    let directory = &desktop.directory;
    local_window(app, SETUP, "index.html", directory.join("webview-setup"))
        .title("OpenDots Desktop · Configuración")
        .inner_size(800.0, 700.0)
        .min_inner_size(540.0, 470.0)
        .build()?;
    Ok(())
}

pub fn show_startup(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(STARTUP) {
        return window.show();
    }
    let directory = &app.state::<Desktop>().directory;
    local_window(app, STARTUP, "startup.html", directory.join("webview-startup"))
        .title("OpenDots Desktop · Inicio")
        .inner_size(500.0, 320.0)
        .min_inner_size(400.0, 290.0)
        .build()?;
    Ok(())
}

fn local_window<'a>(
    app: &'a AppHandle, label: &str, html: &str, directory: PathBuf,
) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    WebviewWindowBuilder::new(app, label, WebviewUrl::App(html.into()))
        .data_directory(directory)
        .on_navigation(|url| {
            url.scheme() == "http" && url.host_str() == Some("tauri.localhost")
                && url.port().is_none() && has_no_credentials(url)
        })
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
}

pub fn launching(app: &AppHandle) -> tauri::Result<()> {
    let desktop = app.state::<Desktop>();
    let _windows = desktop.windows.lock().unwrap();
    if desktop.is_quitting() {
        return Ok(());
    }
    if app.get_webview_window(OPENDOTS).is_none() || app.state::<Supervisor>().endpoint().is_none() {
        desktop.clear_error();
        show_startup(app)?;
    }
    if let Some(window) = app.get_webview_window(SETUP) {
        window.destroy()?;
    }
    Ok(())
}

pub fn watch(app: AppHandle, supervisor: Supervisor) {
    thread::spawn(move || {
        let mut previous = None;
        while !app.state::<Desktop>().is_quitting() {
            let current = supervisor.endpoint();
            if current != previous {
                reconcile(&app, current.clone());
                previous = current;
            }
            thread::sleep(Duration::from_millis(450));
        }
    });
}

fn reconcile(app: &AppHandle, expected: Option<Endpoint>) {
    let desktop = app.state::<Desktop>();
    let _windows = desktop.windows.lock().unwrap();
    if desktop.is_quitting() || app.state::<Supervisor>().endpoint() != expected {
        return;
    }
    if let Some(window) = app.get_webview_window(OPENDOTS) {
        // Keep a bundled window alive before destroying the viewer.
        if show_startup(app).is_err() {
            app.exit(1);
            return;
        }
        let _ = window.destroy();
    }
    if let Some(endpoint) = expected {
        desktop.clear_error();
        if open_view(app, endpoint).is_err() {
            desktop.fail_view();
            let _ = show_startup(app);
        }
    }
}

pub fn retry_view(app: &AppHandle, endpoint: Endpoint) {
    reconcile(app, Some(endpoint));
}

fn has_no_credentials(url: &Url) -> bool {
    url.username().is_empty() && url.password().is_none()
}

fn in_origin(url: &Url, port: u16) -> bool {
    url.scheme() == "http" && url.host_str() == Some("127.0.0.1")
        && url.port_or_known_default() == Some(port) && has_no_credentials(url)
}

fn browser_url(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https") && url.host().is_some() && has_no_credentials(url)
}

fn profile(directory: &Path, installation: &Path) -> PathBuf {
    let bytes: Vec<_> = installation.as_os_str().encode_wide().flat_map(u16::to_le_bytes).collect();
    let digest: String = Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect();
    directory.join("webview-opendots").join(digest)
}

fn open_view(app: &AppHandle, endpoint: Endpoint) -> Result<(), Box<dyn std::error::Error>> {
    let entry = Url::parse(&format!("http://127.0.0.1:{}/", endpoint.port))?;
    let data = profile(&app.state::<Desktop>().directory, &endpoint.installation);
    let supervisor = app.state::<Supervisor>().inner().clone();
    let authorized = endpoint.clone();
    let settings = MenuItem::with_id(app, "settings", "Configuración…", true, Some("Ctrl+,"))?;
    let reload = MenuItem::with_id(app, "reload", "Recargar", true, Some("F5"))?;
    let menu = Submenu::with_items(app, "OpenDots", true, &[&settings, &reload])?;
    let menu = Menu::with_items(app, &[&menu])?;
    let window = WebviewWindowBuilder::new(app, OPENDOTS, WebviewUrl::External(entry))
        .title("OpenDots Desktop")
        .menu(menu)
        .on_menu_event(|window, event| match event.id().as_ref() {
            "settings" => {
                let app = window.app_handle().clone();
                thread::spawn(move || { let _ = show_setup(&app); });
            }
            "reload" => {
                if let Some(view) = window.app_handle().get_webview_window(OPENDOTS) {
                    let _ = view.reload();
                }
            }
            _ => {}
        })
        .inner_size(1240.0, 820.0)
        .min_inner_size(700.0, 500.0)
        .data_directory(data)
        .additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI")
        .devtools(false)
        .on_navigation(move |url| {
            in_origin(url, authorized.port) && supervisor.endpoint().as_ref() == Some(&authorized)
        })
        .build()?;
    let view = window.clone();
    let configured = window.with_webview(move |platform| {
        if configure_view(&view, platform, &endpoint).is_err() {
            thread::spawn(move || {
                let app = view.app_handle();
                let desktop = app.state::<Desktop>();
                let _windows = desktop.windows.lock().unwrap();
                if !desktop.is_quitting() {
                    desktop.fail_view();
                    let _ = show_startup(app);
                    let _ = view.destroy();
                }
            });
        }
    });
    if let Err(error) = configured {
        let _ = window.destroy();
        return Err(error.into());
    }
    let _ = window.set_focus();
    if let Some(startup) = app.get_webview_window(STARTUP) {
        let _ = startup.destroy();
    }
    Ok(())
}

fn configure_view(
    window: &WebviewWindow, platform: tauri::webview::PlatformWebview,
    endpoint: &Endpoint,
) -> windows::core::Result<()> {
    let app = window.app_handle().clone();
    let allowed = endpoint.clone();
    unsafe {
        let webview = platform.controller().CoreWebView2()?;
        let settings = webview.Settings()?;
        settings.SetIsWebMessageEnabled(false)?;
        settings.SetAreHostObjectsAllowed(false)?;
        let privacy: ICoreWebView2Settings4 = settings.cast()?;
        privacy.SetIsPasswordAutosaveEnabled(false)?;
        privacy.SetIsGeneralAutofillEnabled(false)?;
        let mut token = 0;
        webview.add_NewWindowRequested(
            &NewWindowRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()); };
                args.SetHandled(true)?;
                let mut initiated = BOOL::default();
                args.IsUserInitiated(&mut initiated)?;
                if !initiated.as_bool() || app.state::<Supervisor>().endpoint().as_ref() != Some(&allowed) {
                    return Ok(());
                }
                let mut uri = PWSTR::null();
                args.Uri(&mut uri)?;
                let Ok(url) = Url::parse(&take_pwstr(uri)) else { return Ok(()); };
                if in_origin(&url, allowed.port) {
                    let handle = app.clone();
                    let _ = app.run_on_main_thread(move || {
                        if let Some(window) = handle.get_webview_window(OPENDOTS) {
                            let _ = window.navigate(url);
                        }
                    });
                } else if browser_url(&url) {
                    open_browser(url);
                }
                Ok(())
            })),
            &mut token,
        )?;
        Ok(())
    }
}

fn open_browser(url: Url) {
    thread::spawn(move || unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let address = HSTRING::from(url.as_str());
        ShellExecuteW(None, w!("open"), &address, PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL);
        if initialized {
            CoUninitialize();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_exact_loopback_origin_is_embedded() {
        for url in ["http://127.0.0.1:4310/#/spaces/a", "http://127.0.0.1:4310/api"] {
            assert!(in_origin(&Url::parse(url).unwrap(), 4310));
        }
        for url in ["http://localhost:4310/", "http://127.0.0.1:4311/", "https://127.0.0.1:4310/",
            "http://other.invalid:4310/", "http://user@127.0.0.1:4310/"]
        {
            assert!(!in_origin(&Url::parse(url).unwrap(), 4310));
        }
    }

    #[test]
    fn shell_links_are_only_credential_free_http() {
        assert!(browser_url(&Url::parse("https://example.invalid/path?q=1").unwrap()));
        for url in ["file:///C:/example", "javascript:alert(1)", "mailto:test@example.invalid",
            "http://user:password@example.invalid/", "data:text/html,hello"]
        {
            assert!(!browser_url(&Url::parse(url).unwrap()));
        }
    }

    #[test]
    fn profiles_are_stable_and_separate_across_installations() {
        let data = Path::new("app data");
        let first = Path::new("C:/first installation");
        let second = Path::new("C:/second installation");
        assert_eq!(profile(data, first), profile(data, first));
        assert_ne!(profile(data, first), profile(data, second));
        assert!(profile(data, first).starts_with(data.join("webview-opendots")));
    }
}

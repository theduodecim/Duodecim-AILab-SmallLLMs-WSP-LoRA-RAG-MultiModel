use crate::{desktop, preferences::Preferences, supervisor::Phase};
use sha2::{Digest, Sha256};
use std::{cell::RefCell, path::Path, thread};
use tauri::{AppHandle, Manager};
use tray_icon::{
    Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent,
    menu::{Menu, MenuItem, PredefinedMenuItem},
};
use windows::{
    core::GUID,
    Win32::{
        Foundation::HWND,
        UI::Shell::{
            Shell_NotifyIconW, NIF_GUID, NIF_INFO, NIIF_ERROR, NIIF_INFO, NIIF_RESPECT_QUIET_TIME,
            NIIF_WARNING, NIM_MODIFY, NOTIFYICONDATAW,
        },
    },
};

const OPEN: &str = "desktop.tray.open";
const HIDE: &str = "desktop.tray.hide";
const SETTINGS: &str = "desktop.tray.settings";
const LOGS: &str = "desktop.tray.logs";
const RETRY: &str = "desktop.tray.retry";
const EXIT: &str = "desktop.tray.exit";

struct Indicator {
    icon: TrayIcon,
    status: MenuItem,
    retry: MenuItem,
    guid: GUID,
}

thread_local! {
    // The icon, its menu and the Windows message sink live on the Tauri main thread.
    static INDICATOR: RefCell<Option<Indicator>> = const { RefCell::new(None) };
}

pub(crate) fn install(app: &AppHandle, directory: &Path) -> Result<(), Box<dyn std::error::Error>> {
    let image = app.default_window_icon().ok_or("Falta el ícono de OpenDots.")?;
    let icon = Icon::from_rgba(image.rgba().to_vec(), image.width(), image.height())?;
    let menu = Menu::new();
    let status = MenuItem::new("OpenDots · detenido", false, None);
    let open = MenuItem::with_id(OPEN, "Abrir OpenDots", true, None);
    let hide = MenuItem::with_id(HIDE, "Minimizar a la bandeja", true, None);
    let settings = MenuItem::with_id(SETTINGS, "Configuración…", true, None);
    let logs = MenuItem::with_id(LOGS, "Abrir carpeta de registros", true, None);
    let retry = MenuItem::with_id(RETRY, "Iniciar o reintentar servicios", true, None);
    let exit = MenuItem::with_id(EXIT, "Salir de OpenDots Desktop", true, None);
    menu.append_items(&[&status, &PredefinedMenuItem::separator(),
        &open, &hide, &settings, &logs, &retry, &PredefinedMenuItem::separator(), &exit])?;
    let digest = Sha256::digest(directory.as_os_str().as_encoded_bytes());
    let identifier = u128::from_be_bytes(digest[..16].try_into()?);
    let icon = TrayIconBuilder::new()
        .with_guid(identifier)
        .with_tooltip("OpenDots · detenido")
        .with_icon(icon)
        .with_menu(Box::new(menu))
        .with_menu_on_left_click(false)
        .build()?;
    let handle = app.clone();
    TrayIconEvent::set_event_handler(Some(move |event: TrayIconEvent| {
        if matches!(event, TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }) {
            let app = handle.clone();
            thread::spawn(move || desktop::restore(&app));
        }
    }));
    INDICATOR.with_borrow_mut(|slot| {
        *slot = Some(Indicator { icon, status, retry, guid: GUID::from_u128(identifier) });
    });
    Ok(())
}

pub(crate) fn menu_event(app: &AppHandle, id: &str) {
    let app = app.clone();
    match id {
        OPEN => { thread::spawn(move || desktop::restore(&app)); }
        HIDE => desktop::hide_main(&app),
        SETTINGS => { let _ = crate::show_settings(app); }
        LOGS => { let _ = desktop::open_logs(&app); }
        RETRY => { thread::spawn(move || crate::retry_from_tray(app)); }
        EXIT => desktop::exit(&app),
        _ => {}
    }
}

pub(crate) fn update(app: &AppHandle, phase: Phase, managed: bool, view_failed: bool) {
    let notify = app.state::<Preferences>().get().notifications;
    let (status, message) = match (phase, view_failed) {
        (_, true) => ("WebView2 requiere atención", Some(("No se pudo abrir la interfaz. Podés reintentar desde el menú.", NIIF_ERROR))),
        (Phase::Owned, false) if managed => ("OpenDots, Hybrid y gateway disponibles", Some(("OpenDots y los servicios locales están disponibles.", NIIF_INFO))),
        (Phase::Owned, false) => ("OpenDots disponible", Some(("OpenDots está disponible.", NIIF_INFO))),
        (Phase::External, false) => ("OpenDots externo", None),
        (Phase::Recovering, false) => ("Recuperando los servicios", Some(("Un servicio se interrumpió. Se está reintentando el arranque.", NIIF_WARNING))),
        (Phase::Error, false) => ("Error de arranque o de servicio", Some(("Revisá los registros o reintentá desde el menú.", NIIF_ERROR))),
        (Phase::NeedsBuild, false) => ("Falta compilar OpenDots", None),
        (Phase::Stopping, false) => ("Deteniendo servicios", None),
        (Phase::Idle, false) => ("Servicios detenidos", None),
        _ => ("Iniciando servicios", None),
    };
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || INDICATOR.with_borrow(|slot| {
        let Some(tray) = slot else { return; };
        let tooltip = format!("OpenDots · {status}");
        tray.status.set_text(&tooltip);
        let _ = tray.icon.set_tooltip(Some(&tooltip));
        tray.retry.set_enabled(view_failed || matches!(phase, Phase::Idle | Phase::Error | Phase::NeedsBuild));
        if let (true, Some((body, kind))) = (notify, message) {
            let mut data = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: HWND(tray.icon.window_handle()),
                guidItem: tray.guid,
                uFlags: NIF_INFO | NIF_GUID,
                dwInfoFlags: kind | NIIF_RESPECT_QUIET_TIME,
                ..Default::default()
            };
            for (slot, unit) in data.szInfoTitle.iter_mut().zip("OpenDots Desktop".encode_utf16()) { *slot = unit; }
            for (slot, unit) in data.szInfo.iter_mut().zip(body.encode_utf16()) { *slot = unit; }
            let accepted = unsafe { Shell_NotifyIconW(NIM_MODIFY, &data) }.as_bool();
            handle.state::<desktop::Desktop>().log(if accepted {
                "bandeja: aviso nativo aceptado por Windows"
            } else {
                "bandeja: Windows no aceptó el aviso nativo"
            });
        }
    }));
}

pub(crate) fn remove() {
    INDICATOR.with_borrow_mut(|slot| { slot.take(); });
}

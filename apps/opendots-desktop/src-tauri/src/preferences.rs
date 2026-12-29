use crate::settings;
use serde::{Deserialize, Serialize};
use std::{
    ffi::OsStr, fs, io, os::windows::ffi::OsStrExt, path::{Path, PathBuf},
    sync::Mutex,
};
use windows::{
    core::{w, PCWSTR},
    Win32::{
        Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS, WIN32_ERROR},
        System::Registry::{
            RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ,
        },
    },
};

const RUN_KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const VALUE: PCWSTR = w!("Duodecim.OpenDotsDesktop");

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct DesktopPreferences {
    pub minimize_to_tray: bool,
    pub keep_running_on_close: bool,
    pub notifications: bool,
}

impl Default for DesktopPreferences {
    fn default() -> Self {
        Self { minimize_to_tray: false, keep_running_on_close: false, notifications: true }
    }
}

pub(crate) struct Preferences {
    file: PathBuf,
    current: Mutex<DesktopPreferences>,
}

impl Preferences {
    pub(crate) fn new(directory: &Path) -> (Self, bool) {
        let file = directory.join("desktop-preferences.json");
        let loaded = match fs::read(&file) {
            Ok(bytes) => serde_json::from_slice(&bytes).ok(),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Some(DesktopPreferences::default()),
            Err(_) => None,
        };
        (Self { file, current: Mutex::new(loaded.unwrap_or_default()) }, loaded.is_none())
    }

    pub(crate) fn get(&self) -> DesktopPreferences {
        *self.current.lock().unwrap()
    }

    pub(crate) fn save(&self, preferences: DesktopPreferences) -> Result<(), String> {
        let mut current = self.current.lock().unwrap();
        settings::save(&self.file, &preferences)
            .map_err(|_| "No se pudieron guardar las preferencias de escritorio.")?;
        *current = preferences;
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Autostart {
    Disabled,
    Enabled,
    DifferentExecutable,
}

fn command(executable: &Path) -> io::Result<Vec<u16>> {
    if !executable.is_absolute() || !executable.is_file() {
        return Err(io::Error::other("El ejecutable de inicio debe estar en una ruta válida."));
    }
    let text: Vec<u16> = OsStr::new("\"").encode_wide()
        .chain(executable.as_os_str().encode_wide())
        .chain(OsStr::new("\" --background").encode_wide())
        .chain([0]).collect();
    if text.len() > 260 {
        return Err(io::Error::other("Mové el ejecutable a una ruta más corta antes de habilitar el inicio con Windows."));
    }
    Ok(text)
}

fn registry_error(status: WIN32_ERROR) -> io::Error {
    io::Error::from_raw_os_error(status.0 as i32)
}

pub(crate) fn autostart_status() -> io::Result<Autostart> {
    let mut data = [0_u16; 261];
    let mut bytes = std::mem::size_of_val(&data) as u32;
    let result = unsafe { RegGetValueW(HKEY_CURRENT_USER, RUN_KEY, VALUE, RRF_RT_REG_SZ, None, Some(data.as_mut_ptr().cast()), Some(&mut bytes)) };
    match result {
        ERROR_FILE_NOT_FOUND => return Ok(Autostart::Disabled),
        ERROR_SUCCESS => {}
        status => return Err(registry_error(status)),
    }
    let Ok(expected) = command(&std::env::current_exe()?) else { return Ok(Autostart::DifferentExecutable); };
    Ok(if String::from_utf16_lossy(&data[..bytes as usize / 2]).eq_ignore_ascii_case(&String::from_utf16_lossy(&expected)) {
        Autostart::Enabled
    } else {
        Autostart::DifferentExecutable
    })
}

pub(crate) fn set_autostart(enabled: bool) -> io::Result<()> {
    let status = if enabled {
        let value = command(&std::env::current_exe()?)?;
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, RUN_KEY, VALUE, REG_SZ.0, Some(value.as_ptr().cast()), (value.len() * 2) as u32) }
    } else {
        unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN_KEY, VALUE) }
    };
    match status {
        ERROR_SUCCESS => Ok(()),
        ERROR_FILE_NOT_FOUND if !enabled => Ok(()),
        status => Err(registry_error(status)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    #[test]
    fn defaults_are_visible_and_stop_services_on_close() {
        let fixture = Fixture::new();
        let (loaded, corrupt) = Preferences::new(fixture.path());
        assert!(!corrupt);
        assert_eq!(loaded.get(), DesktopPreferences::default());
        let selected = DesktopPreferences { minimize_to_tray: true, keep_running_on_close: true, notifications: false };
        loaded.save(selected).unwrap();
        assert_eq!(Preferences::new(fixture.path()).0.get(), selected);
        fixture.write("desktop-preferences.json", "{bad");
        let (loaded, corrupt) = Preferences::new(fixture.path());
        assert!(corrupt);
        assert_eq!(loaded.get(), DesktopPreferences::default());
    }

    #[test]
    fn run_entry_quotes_existing_executable_and_requests_background_start() {
        let fixture = Fixture::new();
        fixture.write("OpenDots Desktop.exe", "");
        let exe = fixture.path().join("OpenDots Desktop.exe");
        let cmd = command(&exe).unwrap();
        assert_eq!(String::from_utf16(&cmd).unwrap(), format!("\"{}\" --background\0", exe.display()));
        assert!(command(Path::new("relative.exe")).is_err());
    }
}

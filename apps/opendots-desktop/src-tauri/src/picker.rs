use std::path::{Path, PathBuf};
use windows::{
    core::{w, HRESULT, HSTRING},
    Win32::{
        Foundation::{ERROR_CANCELLED, HWND},
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED,
        },
        UI::Shell::{
            FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName, FOS_FILEMUSTEXIST,
            FOS_FORCEFILESYSTEM, FOS_NOCHANGEDIR, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
        },
    },
};

pub enum Pick {
    Installation,
    Node,
}

pub fn select(owner: HWND, kind: Pick, initial: Option<&Path>) -> windows::core::Result<Option<PathBuf>> {
    // This command runs on the Tauri UI thread. Keep the COM objects within its apartment.
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let result = (|| {
            let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            let (option, title) = match kind {
                Pick::Installation => (FOS_PICKFOLDERS, w!("Elegir la instalación de OpenDots")),
                Pick::Node => (FOS_FILEMUSTEXIST, w!("Elegir node.exe")),
            };
            dialog.SetOptions(dialog.GetOptions()? | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR | option)?;
            dialog.SetTitle(title)?;
            if let Some(initial) = initial {
                let folder: windows::core::Result<IShellItem> =
                    SHCreateItemFromParsingName(&HSTRING::from(initial.as_os_str()), None);
                if let Ok(folder) = folder {
                    let _ = dialog.SetFolder(&folder);
                }
            }
            if let Err(error) = dialog.Show(Some(owner)) {
                if error.code() == HRESULT::from_win32(ERROR_CANCELLED.0) {
                    return Ok(None);
                }
                return Err(error);
            }
            let buffer = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let result = buffer.to_string().map(PathBuf::from);
            CoTaskMemFree(Some(buffer.0.cast()));
            Ok(Some(result?))
        })();
        CoUninitialize();
        result
    }
}

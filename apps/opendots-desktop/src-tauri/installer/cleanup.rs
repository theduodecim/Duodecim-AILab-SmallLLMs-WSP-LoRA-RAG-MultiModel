// Embedded in NSIS. Never take a recursive deletion target from the command line.
use std::{env, fs, io, os::windows::fs::MetadataExt, path::Path, thread, time::Duration};

const MARKER: &str = ".opendots-installed";
const REPARSE: u32 = 0x400;

fn ordinary_dir(path: &Path) -> io::Result<()> {
    let meta = path.symlink_metadata()?;
    if meta.is_dir() && meta.file_attributes() & REPARSE == 0 {
        Ok(())
    } else {
        Err(io::ErrorKind::InvalidInput.into())
    }
}

fn remove(path: &Path) -> io::Result<()> {
    let meta = path.symlink_metadata()?;
    if !meta.is_dir() {
        fs::remove_file(path)
    } else if meta.file_attributes() & REPARSE != 0 {
        fs::remove_dir(path)
    } else {
        fs::remove_dir_all(path)
    }
}

fn clean(root: &Path) -> io::Result<()> {
    ordinary_dir(root)?;
    let marker = root.join(MARKER);
    let meta = marker.symlink_metadata()?;
    if !meta.is_file() || meta.file_attributes() & REPARSE != 0 {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    // Split the largest directory into four independent batches. Never
    // enumerate a redirected backend or node_modules directory.
    let backend = root.join("opendots");
    let modules = backend.join("node_modules");
    if ordinary_dir(&backend).is_ok() && ordinary_dir(&modules).is_ok() {
        let packages = fs::read_dir(&modules)?.collect::<io::Result<Vec<_>>>()?;
        thread::scope(|scope| {
            let workers: Vec<_> = (0..4).map(|i| {
                let batch = packages.iter().skip(i).step_by(4);
                scope.spawn(move || {
                    for package in batch {
                        remove(&package.path())?;
                    }
                    Ok::<_, io::Error>(())
                })
            }).collect();
            for worker in workers {
                worker.join().map_err(|_| io::Error::other("worker"))??;
            }
            Ok::<_, io::Error>(())
        })?;
    }
    // Keep the marker until the last step so a blocked file can be retried.
    for item in fs::read_dir(root)? {
        let item = item?;
        if item.file_name() != MARKER {
            remove(&item.path())?;
        }
    }
    fs::remove_file(&marker)?;
    fs::remove_dir(root)
}

fn main() -> io::Result<()> {
    let mut args = env::args_os().skip(1);
    let base = args.next().ok_or(io::ErrorKind::InvalidInput)?;
    let base = Path::new(&base);
    if !base.is_absolute() { return Err(io::ErrorKind::InvalidInput.into()); }
    ordinary_dir(base)?;
    let arg = args.next();
    let folder = match arg.as_deref().and_then(|v| v.to_str()) {
        Some(name @ ("duodecim-managed" | "duodecim-managed.old" | "duodecim-managed.new")) => name,
        _ => return Err(io::ErrorKind::InvalidInput.into()),
    };
    let root = base.canonicalize()?.join(folder);
    for wait in [200, 600, 1200] {
        match clean(&root) {
            Ok(()) => return Ok(()),
            Err(e) if matches!(e.raw_os_error(), Some(5 | 32 | 33 | 145)) =>
                thread::sleep(Duration::from_millis(wait)),
            Err(e) => return Err(e),
        }
    }
    clean(&root)
}

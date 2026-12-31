use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
};

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Selection {
    pub installation: PathBuf,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node_override: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bundled_owner: Option<Vec<u8>>,
}

pub fn load(file: &Path) -> io::Result<Option<Selection>> {
    match fs::read(file) {
        Ok(data) => serde_json::from_slice(&data).map(Some).map_err(io::Error::other),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

pub fn save(file: &Path, selection: &impl Serialize) -> io::Result<()> {
    static SEQUENCE: AtomicUsize = AtomicUsize::new(0);
    let dir = file.parent().ok_or_else(|| io::Error::other("Missing settings directory"))?;
    fs::create_dir_all(dir)?;
    let data = serde_json::to_vec_pretty(selection)?;
    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = dir.join(format!(".settings-{}-{sequence}.tmp", std::process::id()));
    let mut output = OpenOptions::new().create_new(true).write(true).open(&temporary)?;
    let result = (|| {
        output.write_all(&data)?;
        output.sync_all()?;
        drop(output);
        fs::rename(&temporary, file)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    #[test]
    fn creates_and_replaces_settings_with_a_path_containing_spaces() {
        let fixture = Fixture::new();
        let file = fixture.path().join("app data/settings.json");
        assert_eq!(load(&file).unwrap(), None);
        let mut selection = Selection { installation: fixture.path().join("OpenDots installation"), node_override: None, bundled_owner: None };
        save(&file, &selection).unwrap();
        assert_eq!(load(&file).unwrap(), Some(selection.clone()));
        selection.node_override = Some(fixture.path().join("Node runtime/node.exe"));
        save(&file, &selection).unwrap();
        assert_eq!(load(&file).unwrap(), Some(selection));
        assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 1);
    }

    #[test]
    fn reading_invalid_settings_never_rewrites_them() {
        let fixture = Fixture::new();
        let file = fixture.path().join("settings.json");
        fixture.write("settings.json", "{invalid}");
        assert!(load(&file).is_err());
        assert_eq!(fs::read_to_string(file).unwrap(), "{invalid}");
    }
}

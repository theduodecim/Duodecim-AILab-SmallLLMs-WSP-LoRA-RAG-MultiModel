use semver::{Version, VersionReq};
use std::{
    collections::HashSet,
    env, fs,
    io::Read,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct Node {
    pub executable: PathBuf,
    pub version: Version,
    pub npm: Option<Version>,
    pub source: &'static str,
}

impl Node {
    pub fn npm_cli(&self) -> PathBuf {
        self.executable
            .with_file_name("node_modules")
            .join("npm/bin/npm-cli.js")
    }
}

fn fnm_versions(root: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(root.join("node-versions")) else {
        return Vec::new();
    };
    let mut versions: Vec<_> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name();
            let version = Version::parse(name.to_str()?.strip_prefix('v')?).ok()?;
            Some((version, entry.path().join("installation").join("node.exe")))
        })
        .collect();
    versions.sort_by(|a, b| b.0.cmp(&a.0));
    versions.into_iter().map(|(_, path)| path).collect()
}

fn candidates() -> Vec<(PathBuf, &'static str)> {
    let mut paths = Vec::new();
    if let Some(active) = env::var_os("FNM_MULTISHELL_PATH") {
        paths.push((PathBuf::from(active).join("node.exe"), "fnm"));
    }
    let roots = [
        env::var_os("FNM_DIR").map(PathBuf::from),
        env::var_os("APPDATA").map(|p| PathBuf::from(p).join("fnm")),
        env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("fnm")),
        env::var_os("USERPROFILE").map(|p| PathBuf::from(p).join(".fnm")),
    ];
    for root in roots.into_iter().flatten().filter(|p| p.is_absolute()) {
        paths.extend(fnm_versions(&root).into_iter().map(|p| (p, "fnm")));
    }

    // A desktop process may lack FNM_DIR but still have fnm junctions to a custom drive.
    if let Some(local) = env::var_os("LOCALAPPDATA") {
        let multishells = PathBuf::from(local).join("fnm_multishells");
        if let Ok(entries) = fs::read_dir(multishells) {
            let mut entries: Vec<_> = entries.flatten().map(|entry| entry.path()).collect();
            entries.sort_unstable_by(|a, b| b.cmp(a));
            paths.extend(entries.into_iter().map(|p| (p.join("node.exe"), "fnm")));
        }
    }
    if let Some(path) = env::var_os("PATH") {
        paths.extend(env::split_paths(&path).map(|p| (p.join("node.exe"), "PATH")));
    }
    paths
}

pub fn discover(preferred: Option<&Path>, requirement: &VersionReq) -> Option<Node> {
    let mut fallback: Option<Node> = None;
    let mut visited = HashSet::new();
    let candidates = preferred.map_or_else(candidates, |p| vec![(p.to_owned(), "selección manual")]);
    for (path, source) in candidates {
        if !path.is_absolute() {
            continue;
        }
        let Ok(path) = dunce::canonicalize(path) else {
            continue;
        };
        if !visited.insert(path.clone()) || !path.is_file() {
            continue;
        }
        let Some(version) = probe(&path, &["--version".as_ref()])
            .ok()
            .and_then(|v| Version::parse(v.trim().strip_prefix('v')?).ok())
        else {
            continue;
        };
        let npm = app_npm_version(path.parent()?);
        let compatible = requirement.matches(&version);
        let node = Node { executable: path, version, npm, source };
        if compatible && node.npm.is_some() {
            return Some(node);
        }
        if fallback.as_ref().is_none_or(|previous| {
            compatible && !requirement.matches(&previous.version)
        }) {
            fallback = Some(node);
        }
    }
    fallback
}

fn app_npm_version(node_dir: &Path) -> Option<Version> {
    let npm = node_dir.join("node_modules").join("npm");
    if !npm.join("bin").join("npm-cli.js").is_file() {
        return None;
    }
    let metadata: serde_json::Value =
        serde_json::from_slice(&fs::read(npm.join("package.json")).ok()?).ok()?;
    Version::parse(metadata.get("version")?.as_str()?).ok()
}

pub fn probe(executable: &Path, args: &[&std::ffi::OsStr]) -> Result<String, ()> {
    let mut child = Command::new(executable)
        .args(args)
        .env_remove("NODE_OPTIONS")
        .env("NODE_DISABLE_COMPILE_CACHE", "1")
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| ())?;
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(15)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(());
            }
        }
    }
    let mut output = String::new();
    child.stdout.take().ok_or(())?.take(16_384).read_to_string(&mut output).map_err(|_| ())?;
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    #[test]
    fn fnm_versions_uses_semver_order_and_ignores_nonversions() {
        let fixture = Fixture::new();
        for version in ["v22.10.0", "v24.8.0", "v24.24.0", ".downloads"] {
            fs::create_dir_all(fixture.path().join("node-versions").join(version)).unwrap();
        }
        let candidates = fnm_versions(fixture.path());
        assert_eq!(candidates.len(), 3);
        assert!(candidates[0].ends_with("v24.24.0/installation/node.exe"));
        assert!(candidates[2].ends_with("v22.10.0/installation/node.exe"));
    }
}

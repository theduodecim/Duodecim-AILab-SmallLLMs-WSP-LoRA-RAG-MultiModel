// The owner credential is only for the server and runtime beside this executable.
// Never substitute an external installation, a PATH lookup or an npm script.
use crate::{installation, models::dpapi, settings::Selection};
use std::{env, path::PathBuf};

fn paths() -> Option<(PathBuf, PathBuf)> {
    let exe = dunce::canonicalize(env::current_exe().ok()?).ok()?;
    let base = exe.parent()?.join("duodecim-managed");
    let root = base.join("opendots");
    let node = base.join("runtime/node.exe");
    if installation::recognized_root(&root)? != root || dunce::canonicalize(&node).ok()? != node {
        return None;
    }
    for file in [installation::SERVER_ENTRY, installation::CLIENT_ENTRY,
        "dist/server/server/sqlite-agent-runner.js", "dist/server/server/local-database.js"] {
        let path = root.join(file);
        if !path.is_file() || dunce::canonicalize(&path).ok()? != path { return None; }
    }
    Some((root, node))
}

pub fn available() -> bool { paths().is_some() }

pub fn contains(root: &std::path::Path) -> bool {
    paths().is_some_and(|(path, _)| path == root)
}

pub fn select(owner: &str) -> Result<Selection, String> {
    if !(24..=256).contains(&owner.len()) || !owner.bytes().all(|b| b.is_ascii_graphic()) {
        return Err("Usá de 24 a 256 caracteres ASCII visibles, sin espacios.".into());
    }
    let (installation, node) = paths().ok_or("Falta el motor incluido. Reinstalá la aplicación.")?;
    Ok(Selection {
        installation,
        node_override: Some(node),
        bundled_owner: Some(dpapi(owner.as_bytes(), false)?),
    })
}

pub fn verify(selection: &Selection) -> Result<(), &'static str> {
    if selection.bundled_owner.is_some() {
        let (root, node) = paths().ok_or("No se encontró el motor incluido.")?;
        if selection.installation != root || selection.node_override.as_ref() != Some(&node) {
            return Err("Cambió la ubicación del motor. Elegí de nuevo la versión incluida.");
        }
    }
    Ok(())
}

pub fn owner(selection: &Selection) -> Result<String, String> {
    verify(selection)?;
    let protected = selection.bundled_owner.as_ref().ok_or("Falta la clave local.")?;
    String::from_utf8(dpapi(protected, true)?).map_err(|_| "Revisá la clave local.".into())
}

use crate::{runtime, settings::Selection};
use semver::VersionReq;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
};

const ENV_PROBE: &str = include_str!("../../scripts/inspect-env.cjs");
const OPEN_DOTS_NODE: &str = ">=24.0.0";
pub const SERVER_ENTRY: &str = "dist/server/server/index.js";
pub const CLIENT_ENTRY: &str = "dist/client/index.html";
pub const BUILD_MARKER: &str = "dist/.opendots-desktop-incomplete";

#[derive(Deserialize)]
struct Package {
    name: String,
    version: String,
    #[serde(default)]
    scripts: BTreeMap<String, String>,
    engines: Option<Engines>,
}

#[derive(Deserialize)]
struct Engines {
    node: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnvReport {
    loopback: bool,
    port: Option<u16>,
    database: String,
    intelligence: bool,
    custom_intelligence: bool,
    model: bool,
    browser: bool,
    computer: bool,
    voice: bool,
    composio: bool,
    slack: bool,
    web: String,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Status {
    Ready,
    Check,
    Missing,
}

#[derive(Serialize)]
struct Check {
    label: &'static str,
    status: Status,
    detail: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub path: PathBuf,
    pub recognized: bool,
    node_override: Option<PathBuf>,
    checks: Vec<Check>,
}

impl Report {
    fn check(&mut self, label: &'static str, status: Status, detail: impl Into<String>) {
        self.checks.push(Check { label, status, detail: detail.into() });
    }

    fn found(&mut self, label: &'static str, available: bool, yes: &str, no: &str) {
        let (status, detail) = if available { (Status::Ready, yes) } else { (Status::Check, no) };
        self.check(label, status, detail);
    }
}

fn local_file(root: &Path, name: impl AsRef<Path>) -> Option<PathBuf> {
    let path = dunce::canonicalize(root.join(name)).ok()?;
    (path.starts_with(root) && path.is_file()).then_some(path)
}

fn read_package(root: &Path) -> Option<Package> {
    let manifest = local_file(root, "package.json")?;
    let mut contents = Vec::new();
    fs::File::open(manifest).ok()?.take(128 * 1024 + 1).read_to_end(&mut contents).ok()?;
    if contents.len() > 128 * 1024 {
        return None;
    }
    serde_json::from_slice(&contents).ok()
}

fn has_layout(root: &Path) -> (bool, bool) {
    let dev = local_file(root, "src/server/index.ts").is_some()
        && local_file(root, "vite.config.ts").is_some();
    let built = local_file(root, SERVER_ENTRY).is_some() && local_file(root, CLIENT_ENTRY).is_some();
    (dev, built)
}

pub fn recognized_root(path: &Path) -> Option<PathBuf> {
    if !path.is_absolute() {
        return None;
    }
    let root = dunce::canonicalize(path).ok()?;
    let package = read_package(&root)?;
    let (dev, built) = has_layout(&root);
    (package.name == "opendots" && (dev || built)).then_some(root)
}

pub struct Production {
    pub root: PathBuf,
    pub node: runtime::Node,
    pub port: u16,
    pub can_build: bool,
}

impl Production {
    pub fn entries(&self) -> Option<(PathBuf, PathBuf)> {
        Some((
            local_file(&self.root, SERVER_ENTRY)?,
            local_file(&self.root, CLIENT_ENTRY)?,
        ))
    }
}

pub fn production(selection: &Selection) -> Result<Production, &'static str> {
    crate::bundled::verify(selection)?;
    let root = recognized_root(&selection.installation)
        .ok_or("La instalación seleccionada ya no está disponible.")?;
    let package = read_package(&root).ok_or("No se pudo leer package.json.")?;
    let expected = "node --env-file-if-exists=.env dist/server/server/index.js";
    if !package.scripts.get("start").is_some_and(|script| {
        script.split_ascii_whitespace().eq(expected.split_ascii_whitespace())
    }) {
        return Err("El script npm start no coincide con el arranque de producción compatible.");
    }
    let declared = package.engines.as_ref().map_or(OPEN_DOTS_NODE, |e| &e.node);
    let requirement = VersionReq::parse(declared).map_err(|_| "Requisito de Node incompatible.")?;
    let node = runtime::discover(selection.node_override.as_deref(), &requirement)
        .filter(|node| requirement.matches(&node.version) && node.npm.is_some())
        .ok_or("No se encontró un Node compatible con npm. Revisá el diagnóstico.")?;

    if selection.bundled_owner.is_some() {
        return Ok(Production { root, node, port: 4310, can_build: false });
    }
    let dotenv = match fs::symlink_metadata(root.join(".env")) {
        Ok(_) => {
            let path = local_file(&root, ".env").ok_or("El .env queda fuera de la instalación.")?;
            Some(read_env(&node, &path).ok_or("No se pudo comprobar el .env.")?)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return Err("No se pudo acceder al .env."),
    };
    let port = if let Some(value) = std::env::var_os("PORT") {
        value.to_str().and_then(|value| value.trim().parse::<u16>().ok())
    } else {
        dotenv.map_or(Some(4310), |env| env.port)
    };
    let port = port.filter(|value| *value != 0).ok_or("El puerto de OpenDots no es válido.")?;
    let can_build = has_layout(&root).0
        && package.scripts.get("build").is_some_and(|script| !script.trim().is_empty());
    Ok(Production { root, node, port, can_build })
}

fn read_env(node: &runtime::Node, path: &Path) -> Option<EnvReport> {
    let output = runtime::probe(
        &node.executable,
        &["-e".as_ref(), ENV_PROBE.as_ref(), "--".as_ref(), path.as_os_str()],
    ).ok()?;
    serde_json::from_str(&output).ok()
}

pub fn inspect(selection: &Selection) -> Report {
    let mut report = Report {
        path: selection.installation.clone(),
        recognized: false,
        node_override: selection.node_override.clone(),
        checks: Vec::new(),
    };
    let Some(root) = recognized_root(&selection.installation) else {
        report.check("Instalación", Status::Missing, "No se encontró un package.json de OpenDots con su estructura de servidor y cliente.");
        return report;
    };
    let Some(package) = read_package(&root) else {
        report.check("Instalación", Status::Missing, "No se pudo volver a leer package.json.");
        return report;
    };
    report.path = root.clone();
    report.recognized = true;
    report.check("Instalación", Status::Ready, format!("OpenDots {}", package.version));

    let script = |name: &str| package.scripts.get(name).is_some_and(|s| !s.trim().is_empty());
    let (dev, built) = has_layout(&root);
    report.found("Desarrollo", dev && script("dev"), "Disponible: npm run dev.", "No se encontró el script dev con su estructura.");
    let incomplete = root.join(BUILD_MARKER).exists();
    let ready = built && script("start") && !incomplete;
    let production = if incomplete {
        "La compilación anterior quedó incompleta. Volvé a ejecutar npm run build desde el lanzador."
    } else if ready {
        "Artefactos listos para npm start."
    } else if script("build") && script("start") {
        "Hay scripts build y start. Falta compilar los artefactos de dist."
    } else {
        "Falta el script de arranque de producción o su compilación."
    };
    report.check("Producción", if ready { Status::Ready } else { Status::Check }, production);

    let deps = ["hono", "@hono/node-server", "@tanstack/ai-openai"];
    let present = deps.iter().filter(|dep| local_file(&root, format!("node_modules/{dep}/package.json")).is_some()).count();
    let dev_deps = ["vite", "tsx", "concurrently"].iter().all(|dep| local_file(&root, format!("node_modules/{dep}/package.json")).is_some());
    report.check(
        "Dependencias",
        if present == deps.len() && (!dev || dev_deps) { Status::Ready } else { Status::Check },
        format!("{present}/{} paquetes de servidor detectados. Dependencias de desarrollo: {}.",
            deps.len(), if dev_deps { "detectadas" } else { "incompletas" }),
    );

    let declared = package.engines.as_ref().map_or(OPEN_DOTS_NODE, |e| &e.node);
    let required = VersionReq::parse(declared);
    let node = runtime::discover(
        selection.node_override.as_deref(),
        required.as_ref().unwrap_or(&VersionReq::STAR),
    );
    match &node {
        Some(node) => {
            let compatible = required.as_ref().is_ok_and(|req| req.matches(&node.version));
            report.check("Node.js", if compatible { Status::Ready } else { Status::Check },
                format!("{} · {} · requisito: {declared}. {}", node.version, node.source, node.executable.display()));
            report.check("npm", if node.npm.is_some() { Status::Ready } else { Status::Check },
                node.npm.as_ref().map_or_else(|| "No se encontró npm junto al Node seleccionado.".to_owned(),
                    |version| format!("{version} · disponible junto a Node.")));
        }
        None => {
            report.check("Node.js", Status::Missing, format!("No se encontró un Node utilizable. Requisito: {declared}."));
            report.check("npm", Status::Check, "Seleccioná primero un node.exe.");
        }
    }

    if selection.bundled_owner.is_some() {
        report.check("SQLite local", Status::Ready, "Datos de la cuenta de Windows en AppData. Puerto local 4310.");
        return report;
    }
    let dotenv = local_file(&root, ".env");
    report.found("Archivo .env", dotenv.is_some(), "Presente en la instalación.", "No se encontró un .env dentro de la instalación.");
    let parsed = dotenv.as_ref().zip(node.as_ref()).and_then(|(path, node)| read_env(node, path));
    if let Some(env) = parsed {
        append_env_checks(&mut report, &root, env);
    } else {
        report.check("Configuración del servidor", Status::Check,
            "El puerto, SQLite y los servicios de .env se muestran cuando Node puede leer la configuración.");
    }
    report
}

fn append_env_checks(report: &mut Report, root: &Path, env: EnvReport) {
    match (env.loopback, env.port) {
        (true, Some(port)) => report.check("Servidor", Status::Ready, format!("Puerto local {port} configurado.")),
        (_, None) => report.check("Servidor", Status::Check, "El puerto de .env no es válido."),
        (false, Some(port)) => report.check("Servidor", Status::Check, format!("Puerto {port}. El host configurado no es loopback.")),
    }

    let database = Path::new(&env.database);
    let relative = if database.is_absolute() { database.strip_prefix(root).ok() } else { Some(database) };
    match relative {
        _ if env.database == ":memory:" => report.check("SQLite", Status::Check, "Configurada en memoria."),
        Some(path) if !path.as_os_str().is_empty() && path.components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir)) => {
            let exists = local_file(root, path).is_some();
            let state = if exists { "presente" } else { "sin archivo verificable" };
            report.check("SQLite", if exists { Status::Ready } else { Status::Check }, format!("{} · {state}.", path.display()));
        }
        _ => report.check("SQLite", Status::Check, "Ubicación fuera de la instalación o sin una ruta verificable."),
    }

    report.found("Modelo original", env.model, "Configuración de modelo y clave presentes.", "Falta el modelo o su clave en .env.");
    let intelligence = if env.custom_intelligence { "Endpoint personalizado configurado." } else { "Servicio hospedado configurado." };
    report.found("CopilotKit Intelligence", env.intelligence, intelligence, "Sin credencial configurada para conversaciones.");
    let enabled = [(env.browser, "Navegador"), (env.computer, "Computadoras"), (env.voice, "Voz"),
        (env.composio, "Composio"), (env.slack, "Slack")];
    let configured: Vec<_> = enabled.into_iter().filter_map(|(on, name)| on.then_some(name)).collect();
    let services = if configured.is_empty() { "Sin otros servicios configurados.".to_owned() } else { format!("{} configurados.", configured.join(", ")) };
    report.check("Servicios auxiliares", Status::Check, format!("Búsqueda: {}. {services} Conectividad pendiente.", env.web));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    #[test]
    fn recognizes_a_source_installation_with_spaces() {
        let project = Fixture::new();
        project.write("package.json", r#"{"name":"opendots","version":"0.1.0"}"#);
        project.write("vite.config.ts", "");
        assert!(recognized_root(project.path()).is_none());
        project.write("src/server/index.ts", "");
        assert_eq!(recognized_root(project.path()), Some(dunce::canonicalize(project.path()).unwrap()));
    }

    #[test]
    fn recognizes_a_built_installation_and_rejects_other_packages() {
        let project = Fixture::new();
        project.write("dist/client/index.html", "");
        project.write("dist/server/server/index.js", "");
        project.write("package.json", r#"{"name":"unrelated","version":"0.1.0"}"#);
        assert!(recognized_root(project.path()).is_none());
        project.write("package.json", r#"{"name":"opendots","version":"0.1.0"}"#);
        assert!(recognized_root(project.path()).is_some());
    }
}

use super::*;
use crate::test_support::Fixture;
use std::{
    os::windows::process::CommandExt,
    process::{Child, Command, Stdio},
};

const HTML: &str = "<!doctype html><title>OpenDots test</title>";
const START: &str = "node --env-file-if-exists=.env dist/server/server/index.js";
const SERVER: &str = r#"
const fs = require('node:fs')
const http = require('node:http')
const { spawn } = require('node:child_process')
const mode = fs.existsSync('mode.txt') ? fs.readFileSync('mode.txt', 'utf8') : ''
if (mode === 'fail' || process.env.OPENAI_MODEL === 'fail-start') process.exit(7)
const external = process.env.OPENDOTS_FIXTURE_EXTERNAL === '1'
const child = external ? null : spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
const env = process.env
fs.writeFileSync('observed.json', JSON.stringify({
  child: child?.pid,
  original: env.OPENAI_MODEL === 'original-model' &&
    env.OPENAI_API_KEY === 'original-key' && env.OPENAI_BASE_URL === 'http://127.0.0.1:9/v1',
  injected: env.OPENAI_MODEL === 'injected-model' &&
    env.OPENAI_API_KEY === 'injected-key' && env.OPENAI_BASE_URL === 'https://fixture.invalid/v1',
}))
const html = fs.readFileSync('dist/client/index.html')
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': html.length })
  res.end(html)
  if (req.url === '/fixture-crash') setTimeout(() => process.exit(43), 30)
})
function stop() {
  fs.writeFileSync('received-sigint', '')
  child?.kill()
  server.close(() => process.exit(0))
}
process.on('SIGINT', stop)
if (external) {
  process.stdin.on('end', stop)
  process.stdin.resume()
}
if (mode !== 'timeout') server.listen(Number(env.PORT), env.HOST)
else setInterval(() => {}, 1000)
"#;

fn node() -> PathBuf {
    dunce::canonicalize(std::env::var_os("OPENDOTS_TEST_NODE")
        .expect("run npm test with Node 24 or set OPENDOTS_TEST_NODE")).unwrap()
}

fn free_port() -> u16 {
    TcpListener::bind(identity::address(0)).unwrap().local_addr().unwrap().port()
}

fn write_project(fixture: &Fixture, port: u16) {
    fixture.write("package.json", &format!(
        r#"{{"name":"opendots","version":"0.1.0","engines":{{"node":">=24.0.0"}},"scripts":{{"start":"{START}","build":"node build.cjs"}}}}"#
    ));
    fixture.write("src/server/index.ts", "");
    fixture.write("vite.config.ts", "");
    fixture.write("fixture.cjs", SERVER);
    fixture.write("build.cjs", &format!(r#"
const fs = require('node:fs')
fs.mkdirSync('dist/server/server', {{ recursive: true }})
fs.mkdirSync('dist/client', {{ recursive: true }})
fs.copyFileSync('fixture.cjs', 'dist/server/server/index.js')
fs.writeFileSync('dist/client/index.html', {html:?})
if (fs.existsSync('fail-build')) process.exit(8)
"#, html = HTML));
    fixture.write(".env", &format!(
        "HOST=127.0.0.1\nPORT={port}\nOPENAI_BASE_URL=http://127.0.0.1:9/v1\nOPENAI_API_KEY=original-key\nOPENAI_MODEL=original-model\n"
    ));
}

fn selection(root: &Path) -> Selection {
    Selection { installation: root.into(), node_override: Some(node()), bundled_owner: None }
}

fn wait_for(supervisor: &Supervisor, phase: Phase, seconds: u64) -> Snapshot {
    let deadline = Instant::now() + Duration::from_secs(seconds);
    loop {
        let current = supervisor.snapshot();
        if current.phase == phase {
            return current;
        }
        assert!(current.phase != Phase::Error && Instant::now() < deadline,
            "expected {phase:?}, reached {:?}: {}", current.phase, current.detail);
        thread::sleep(Duration::from_millis(70));
    }
}

#[test]
fn switches_saved_profiles_and_recovers_the_previous_owned_server() {
    use crate::models::{Destination, Draft, Models};

    let fixture = Fixture::new();
    let port = free_port();
    write_project(&fixture, port);
    let env_before = fs::read(fixture.path().join(".env")).unwrap();
    let selection = selection(fixture.path());
    let supervisor = Supervisor::new(fixture.path());
    let models = Models::new(fixture.path());
    models.start(&supervisor, selection.clone(), true).unwrap();
    let initial = supervisor.endpoint().or_else(|| {
        wait_for(&supervisor, Phase::Owned, 30);
        supervisor.endpoint()
    }).unwrap();

    let make = |model: &str, base: &str, key: &str| Draft {
        id: None, name: model.to_owned(), base_url: base.to_owned(),
        api_key: key.to_owned(), model: model.to_owned(),
    };
    let profile = models.save(make("injected-model", "https://fixture.invalid/v1", "injected-key")).unwrap();
    let failing = models.save(make("fail-start", "https://fixture.invalid/v1", "local")).unwrap();
    assert!(models.apply(&supervisor, selection.clone(), Destination::Profile { id: profile }, false, false).is_err());
    assert_eq!(supervisor.endpoint().unwrap(), initial);
    models.apply(&supervisor, selection.clone(), Destination::Profile { id: profile }, true, false).unwrap();
    let injected = supervisor.endpoint().unwrap();
    assert_ne!(injected, initial);
    let observed: serde_json::Value = serde_json::from_slice(&fs::read(fixture.path().join("observed.json")).unwrap()).unwrap();
    assert_eq!(observed["injected"], true);
    let applied = serde_json::to_value(models.view(&supervisor).unwrap()).unwrap();
    assert_eq!(applied["applied"]["profile"]["id"], profile);

    let failure = models.apply(&supervisor, selection.clone(), Destination::Profile { id: failing }, true, false).unwrap_err();
    assert!(failure.contains("Se recuperó el perfil anterior."));
    assert_ne!(supervisor.endpoint().unwrap(), injected);
    assert_eq!(serde_json::to_value(models.view(&supervisor).unwrap()).unwrap()["applied"]["profile"]["id"], profile);
    assert!(models.delete(profile).is_err());

    // A new controller reloads the last verified profile from the same AppData.
    let restored = Models::new(fixture.path());
    assert_eq!(serde_json::to_value(restored.view(&supervisor).unwrap()).unwrap()["startup"]["profile"]["id"], profile);
    restored.apply(&supervisor, selection, Destination::Previous, true, false).unwrap();
    let observed: serde_json::Value = serde_json::from_slice(&fs::read(fixture.path().join("observed.json")).unwrap()).unwrap();
    assert_eq!(observed["original"], true);
    assert_eq!(fs::read(fixture.path().join(".env")).unwrap(), env_before);
    assert!(supervisor.stop());
    wait_for(&supervisor, Phase::Idle, 15);
    free_again(port);
}

fn free_again(port: u16) {
    let deadline = Instant::now() + Duration::from_secs(6);
    while identity::port_state(port).ok() != Some(Port::Free) {
        assert!(Instant::now() < deadline, "port {port} was retained");
        thread::sleep(Duration::from_millis(80));
    }
}

fn assert_gone(pid: u32) {
    let deadline = Instant::now() + Duration::from_secs(6);
    while Process::open(pid).is_ok_and(|process| process.exited().is_none()) {
        assert!(Instant::now() < deadline, "descendant {pid} was retained");
        thread::sleep(Duration::from_millis(80));
    }
}

fn observed(root: &Path) -> serde_json::Value {
    serde_json::from_slice(&fs::read(root.join("observed.json")).unwrap()).unwrap()
}

fn injected() -> ModelEnvironment {
    ModelEnvironment {
        base_url: "https://fixture.invalid/v1".into(),
        api_key: "injected-key".into(),
        model: "injected-model".into(),
    }
}

#[test]
fn builds_and_starts_once_injects_and_restores_the_model_and_stops_descendants() {
    let project = Fixture::new();
    let port = free_port();
    write_project(&project, port);
    let root = project.path();
    let dotenv = fs::read(root.join(".env")).unwrap();
    let supervisor = Supervisor::new(root);
    supervisor.start(selection(root), true, Some(injected())).unwrap();
    assert!(supervisor.start(selection(root), true, None).is_err());
    let status = wait_for(&supervisor, Phase::Owned, 25);
    assert!(status.events.iter().any(|event| event.contains("npm run build")));
    assert!(identity::matches_client(port, HTML.as_bytes()));
    let record = observed(root);
    assert_eq!(record["injected"], true);
    assert!(supervisor.stop());
    wait_for(&supervisor, Phase::Idle, 15);
    free_again(port);
    assert_gone(record["child"].as_u64().unwrap() as u32);
    assert_eq!(fs::read(root.join(".env")).unwrap(), dotenv);
    assert!(!fs::read_to_string(root.join("supervisor.log")).unwrap().contains("injected-key"));
    supervisor.start(selection(root), false, None).unwrap();
    wait_for(&supervisor, Phase::Owned, 15);
    assert_eq!(observed(root)["original"], true);
    assert!(supervisor.stop());
    wait_for(&supervisor, Phase::Idle, 15);
    free_again(port);
}

#[test]
fn occupied_port_is_reported_without_touching_the_listener() {
    let project = Fixture::new();
    let outsider = TcpListener::bind(identity::address(0)).unwrap();
    let port = outsider.local_addr().unwrap().port();
    write_project(&project, port);
    let supervisor = Supervisor::new(project.path());
    supervisor.start(selection(project.path()), true, None).unwrap();
    let error = wait_for(&supervisor, Phase::Error, 10);
    assert!(error.detail.contains("ocupado"));
    assert_eq!(identity::port_state(port).unwrap(), Port::Loopback(std::process::id()));
    assert!(!project.path().join("dist").exists());
}

#[test]
fn recovers_from_failed_build_early_exit_and_startup_timeout() {
    let project = Fixture::new();
    let port = free_port();
    write_project(&project, port);
    let mut supervisor = Supervisor::new(project.path());
    supervisor.startup_timeout = Duration::from_secs(4);
    let root = project.path();
    project.write("fail-build", "");
    supervisor.start(selection(root), true, None).unwrap();
    assert!(wait_for(&supervisor, Phase::Error, 15).detail.contains("código 8"));
    assert!(root.join("dist/.opendots-desktop-incomplete").is_file());
    supervisor.start(selection(root), false, None).unwrap();
    assert!(wait_for(&supervisor, Phase::NeedsBuild, 10).detail.contains("compilación"));
    fs::remove_file(root.join("fail-build")).unwrap();
    project.write("mode.txt", "fail");
    supervisor.start(selection(root), true, None).unwrap();
    assert!(wait_for(&supervisor, Phase::Error, 15).detail.contains("código 7"));
    project.write("mode.txt", "timeout");
    supervisor.start(selection(root), false, None).unwrap();
    assert!(wait_for(&supervisor, Phase::Error, 15).detail.contains("tiempo de arranque"));
    assert_gone(observed(root)["child"].as_u64().unwrap() as u32);
    project.write("mode.txt", "");
    supervisor.start(selection(root), false, None).unwrap();
    wait_for(&supervisor, Phase::Owned, 15);
    supervisor.stop();
    wait_for(&supervisor, Phase::Idle, 15);
    free_again(port);
}

#[test]
fn recovers_once_after_an_owned_listener_exits_unexpectedly() {
    use std::{io::Read, net::TcpStream};
    let project = Fixture::new();
    let port = free_port();
    write_project(&project, port);
    let root = project.path();
    let supervisor = Supervisor::new(root);
    supervisor.start(selection(root), true, None).unwrap();
    wait_for(&supervisor, Phase::Owned, 30);
    let first = supervisor.endpoint().unwrap();
    let fail = || {
        let mut socket = TcpStream::connect(identity::address(port)).unwrap();
        socket.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        socket.write_all(b"GET /fixture-crash HTTP/1.0\r\n\r\n").unwrap();
        let mut response = Vec::new();
        socket.read_to_end(&mut response).unwrap();
        assert!(response.starts_with(b"HTTP/1.1 200"));
    };
    fail();
    wait_for(&supervisor, Phase::Recovering, 10);
    wait_for(&supervisor, Phase::Owned, 20);
    let second = supervisor.endpoint().unwrap();
    assert_ne!(first, second);
    assert_gone(first.pid);
    fail();
    let result = wait_for(&supervisor, Phase::Error, 12);
    assert!(result.detail.contains("43"));
    assert_eq!(result.events.iter().filter(|line| line.contains("un intento de recuperación")).count(), 1);
    free_again(port);
    assert_gone(second.pid);
}

struct ChildGuard(Child);

impl Drop for ChildGuard {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[test]
fn recognizes_an_absolute_external_entry_and_preserves_it() {
    let project = Fixture::new();
    let port = free_port();
    write_project(&project, port);
    project.write(installation::SERVER_ENTRY, SERVER);
    project.write(installation::CLIENT_ENTRY, HTML);
    let root = project.path();
    let node = node();
    let external = ChildGuard(Command::new(&node)
        .arg("--env-file-if-exists=.env").arg(root.join(installation::SERVER_ENTRY))
        .current_dir(root).env("PORT", port.to_string()).env("HOST", "127.0.0.1")
        .env("OPENDOTS_FIXTURE_EXTERNAL", "1")
        .creation_flags(0x08000000)
        .stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap());
    let deadline = Instant::now() + Duration::from_secs(8);
    while !identity::matches_client(port, HTML.as_bytes()) {
        assert!(Instant::now() < deadline, "external fixture did not start");
        thread::sleep(Duration::from_millis(100));
    }
    let supervisor = Supervisor::new(root);
    supervisor.start(selection(root), false, None).unwrap();
    wait_for(&supervisor, Phase::External, 12);
    assert!(!supervisor.stop());
    assert_eq!(identity::port_state(port).unwrap(), Port::Loopback(external.0.id()));
    // The test owns this fixture and closes it through its stdin.
    let mut external = external;
    drop(external.0.stdin.take());
    free_again(port);
}

#[test]
fn force_closing_the_launcher_reaps_the_entire_job() {
    let project = Fixture::new();
    let port = free_port();
    write_project(&project, port);
    let root = project.path();
    let mut controller = ChildGuard(Command::new(std::env::current_exe().unwrap())
        .args(["--ignored", "--exact", "supervisor::tests::forced_close_controller"])
        .env("OPENDOTS_FORCE_TEST_ROOT", root)
        .stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap());
    let deadline = Instant::now() + Duration::from_secs(30);
    while !root.join("owned-ready").exists() {
        assert!(controller.0.try_wait().unwrap().is_none() && Instant::now() < deadline,
            "test controller did not start OpenDots");
        thread::sleep(Duration::from_millis(100));
    }
    let Port::Loopback(server) = identity::port_state(port).unwrap() else {
        panic!("test server was not listening");
    };
    assert_ne!(server, std::process::id());
    let worker = observed(root)["child"].as_u64().unwrap() as u32;
    controller.0.kill().unwrap();
    controller.0.wait().unwrap();
    free_again(port);
    assert_gone(server);
    assert_gone(worker);
}

#[test]
#[ignore = "started by the forced-close test"]
fn forced_close_controller() {
    let root = PathBuf::from(std::env::var_os("OPENDOTS_FORCE_TEST_ROOT").unwrap());
    let supervisor = Supervisor::new(&root);
    supervisor.start(selection(&root), true, None).unwrap();
    wait_for(&supervisor, Phase::Owned, 20);
    fs::write(root.join("owned-ready"), "").unwrap();
    thread::sleep(Duration::from_secs(45));
    supervisor.stop();
    wait_for(&supervisor, Phase::Idle, 15);
}

#[test]
#[ignore = "requires an isolated copy of OpenDots and its installed dependencies"]
fn upstream_production_on_isolated_sqlite() {
    let root = PathBuf::from(std::env::var_os("OPENDOTS_ISOLATED_ROOT").unwrap());
    let env_file = root.join(".env");
    let before = fs::read(&env_file).unwrap();
    let contents = std::str::from_utf8(&before).unwrap();
    assert!(contents.lines().any(|line| line == "OPENAI_MODEL=synthetic-original-model"));
    assert!(contents.lines().any(|line| line == "DO_NOT_TRACK=1"));
    assert!(contents.lines().any(|line| line == "DATABASE_PATH=data/opendots.sqlite"));
    assert!(contents.lines().all(|line| !line.contains("INTELLIGENCE_API_KEY=")));
    assert!(root.join("node_modules/@hono/node-server/package.json").is_file());
    for key in ["DATABASE_PATH", "PORT", "INTELLIGENCE_API_KEY", "CPK_INTELLIGENCE_API_KEY", "SLACK_CHANNEL_NAME"] {
        assert!(std::env::var_os(key).is_none(), "remove inherited {key} before this isolated test");
    }
    if std::env::var_os("OPENDOTS_EXPECT_RUNTIME_ENV").is_some() {
        match fs::remove_file(root.join("runtime-model.json")) {
            Ok(()) => {},
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {},
            Err(error) => panic!("could not reset the synthetic environment observation: {error}"),
        }
    }
    let app_data = Fixture::new();
    let supervisor = Supervisor::new(app_data.path());
    supervisor.start(selection(&root), true, Some(injected())).unwrap();
    assert!(supervisor.start(selection(&root), true, None).is_err());
    let status = wait_for(&supervisor, Phase::Owned, 310);
    let port = status.port.unwrap();
    assert!(root.join("data/opendots.sqlite").is_file());
    assert!(identity::matches_client(port, &identity::client_bytes(&root.join(installation::CLIENT_ENTRY)).unwrap()));
    if std::env::var_os("OPENDOTS_EXPECT_RUNTIME_ENV").is_some() {
        let probe: serde_json::Value = serde_json::from_slice(&fs::read(root.join("runtime-model.json")).unwrap()).unwrap();
        assert_eq!(probe["all_three_match"], true);
    }
    supervisor.stop();
    wait_for(&supervisor, Phase::Idle, 16);
    free_again(port);

    let occupied = TcpListener::bind(identity::address(port)).unwrap();
    supervisor.start(selection(&root), false, None).unwrap();
    assert!(wait_for(&supervisor, Phase::Error, 10).detail.contains("ocupado"));
    assert_eq!(identity::port_state(port).unwrap(), Port::Loopback(std::process::id()));
    drop(occupied);

    let entry = root.join(installation::SERVER_ENTRY);
    let mut external = ChildGuard(Command::new(node()).arg("--env-file-if-exists=.env").arg(entry)
        .current_dir(&root).env("PORT", port.to_string()).env("HOST", "127.0.0.1")
        .creation_flags(0x08000000)
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap());
    let deadline = Instant::now() + Duration::from_secs(15);
    let index = identity::client_bytes(&root.join(installation::CLIENT_ENTRY)).unwrap();
    while !identity::matches_client(port, &index) {
        assert!(external.0.try_wait().unwrap().is_none() && Instant::now() < deadline);
        thread::sleep(Duration::from_millis(100));
    }
    supervisor.start(selection(&root), false, None).unwrap();
    wait_for(&supervisor, Phase::External, 12);
    assert!(!supervisor.stop());
    assert!(identity::matches_client(port, &index));
    // Only the test, which spawned this isolate separately, reaps it here.
    drop(external);
    free_again(port);

    let mut timed_out = Supervisor::new(app_data.path());
    timed_out.startup_timeout = Duration::ZERO;
    timed_out.start(selection(&root), false, None).unwrap();
    assert!(wait_for(&timed_out, Phase::Error, 10).detail.contains("tiempo de arranque"));
    free_again(port);
    supervisor.start(selection(&root), false, None).unwrap();
    wait_for(&supervisor, Phase::Owned, 15);
    supervisor.stop();
    wait_for(&supervisor, Phase::Idle, 16);
    free_again(port);
    assert_eq!(fs::read(env_file).unwrap(), before);
    println!("Isolated production on {port}: startup, owned shutdown, conflict, external identity, timeout/retry, .env preserved.");
}

#[test]
#[ignore = "runs from the installed NSIS directory with the bundled runtime"]
fn installed_backend_uses_private_sqlite_and_stops() {
    let data = Fixture::new();
    let path = data.path().join("settings.json");
    let key = "synthetic-owner-credential-for-ci-only";
    assert!(crate::bundled::select("short").is_err());
    let selected = crate::bundled::select(key).unwrap();
    crate::settings::save(&path, &selected).unwrap();
    assert!(!fs::read_to_string(&path).unwrap().contains(key));
    let mut wrong = selected.clone();
    wrong.node_override = None;
    assert!(crate::bundled::owner(&wrong).is_err());
    let db = data.path().join("threads/bundled/pilot.sqlite");
    for _ in 0..2 {
        let restored = crate::settings::load(&path).unwrap().unwrap();
        assert_eq!(crate::bundled::owner(&restored).unwrap(), key);
        let supervisor = Supervisor::new(data.path());
        supervisor.start(restored, false, None).unwrap();
        let status = wait_for(&supervisor, Phase::Owned, 55);
        assert!(db.is_file());
        assert!(!selected.installation.join("data/opendots.sqlite").exists());
        supervisor.stop();
        wait_for(&supervisor, Phase::Idle, 18);
        free_again(status.port.unwrap());
        assert!(!fs::read_to_string(data.path().join("supervisor.log")).unwrap().contains(key));
    }
}

use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    os::windows::process::CommandExt,
    path::Path,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const SCRIPT: &str = include_str!("../../scripts/probe-model.cjs");
const CREATE_NO_WINDOW: u32 = 0x08000000;
const PROBE_ERROR: &str = "No se pudo ejecutar la comprobación local con Node.";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Request<'a> {
    base_url: &'a str,
    key: &'a str,
    model: &'a str,
    inference: bool,
    timeout_ms: u64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ProbeState {
    Available,
    InferenceOk,
    NoCatalog,
    EmptyCatalog,
    ModelMissing,
    Redirect,
    Auth,
    Timeout,
    Http,
    Connection,
    Invalid,
    TooLarge,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResultView {
    state: ProbeState,
    http_status: Option<u16>,
    latency_ms: u64,
    models: Vec<String>,
}

pub(crate) fn run(
    node: &Path, base_url: &str, key: &str, model: &str, inference: bool,
) -> Result<ResultView, String> {
    let timeout_ms = if inference { 25_000 } else { 10_000 };
    let mut child = Command::new(node)
        .args(["--eval", SCRIPT])
        .env_clear()
        .envs(std::env::var_os("SystemRoot").map(|system| ("SystemRoot", system)))
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| PROBE_ERROR)?;
    let mut input = child.stdin.take().expect("created with stdin");
    let mut payload = serde_json::to_vec(&Request { base_url, key, model, inference, timeout_ms })
        .map_err(|_| PROBE_ERROR)?;
    let writer = thread::spawn(move || {
        let result = input.write_all(&payload);
        payload.fill(0);
        result
    });
    let output = child.stdout.take().expect("created with stdout");
    let reader = thread::spawn(move || {
        let mut json = Vec::new();
        output.take(256 * 1024).read_to_end(&mut json).map(|_| json)
    });
    let deadline = Instant::now() + Duration::from_millis(timeout_ms + 3_000);
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(30)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
        }
    };
    writer.join().map_err(|_| PROBE_ERROR)?.map_err(|_| PROBE_ERROR)?;
    let json = reader.join().map_err(|_| PROBE_ERROR)?.map_err(|_| PROBE_ERROR)?;
    let Some(status) = status else {
        return Ok(ResultView {
            state: ProbeState::Timeout, http_status: None, latency_ms: timeout_ms, models: vec![],
        });
    };
    if !status.success() {
        return Err(PROBE_ERROR.into());
    }
    serde_json::from_slice(&json).map_err(|_| PROBE_ERROR.into())
}

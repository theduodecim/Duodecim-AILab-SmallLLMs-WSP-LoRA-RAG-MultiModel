use crate::{process::Process, runtime};
use std::{
    ffi::OsString,
    fs::File,
    io::{self, Read, Write},
    mem::{offset_of, size_of},
    net::{Ipv4Addr, SocketAddr, TcpStream},
    os::windows::ffi::{OsStrExt, OsStringExt},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{LocalFree, ERROR_INSUFFICIENT_BUFFER, HLOCAL, NO_ERROR},
        NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID,
            TCP_TABLE_OWNER_PID_LISTENER,
        },
        Networking::WinSock::AF_INET,
        UI::Shell::CommandLineToArgvW,
    },
};

#[derive(Debug, PartialEq, Eq)]
pub enum Port {
    Free,
    Loopback(u32),
    Conflict,
}

pub fn address(port: u16) -> SocketAddr {
    (Ipv4Addr::LOCALHOST, port).into()
}

pub fn port_state(port: u16) -> io::Result<Port> {
    let mut size = 0_u32;
    let flags = TCP_TABLE_OWNER_PID_LISTENER;
    let family = AF_INET.0.into();
    for _ in 0..4 {
        let mut table = vec![0_u32; (size as usize).div_ceil(size_of::<u32>())];
        let pointer = (!table.is_empty()).then(|| table.as_mut_ptr().cast());
        let status = unsafe { GetExtendedTcpTable(pointer, &mut size, false, family, flags, 0) };
        if status == ERROR_INSUFFICIENT_BUFFER.0 {
            continue;
        }
        if status != NO_ERROR.0 {
            return Err(io::Error::from_raw_os_error(status as i32));
        }
        let bytes = table.len() * size_of::<u32>();
        let offset = offset_of!(MIB_TCPTABLE_OWNER_PID, table);
        let count = table.first().copied().unwrap_or_default() as usize;
        if bytes < offset || count > (bytes - offset) / size_of::<MIB_TCPROW_OWNER_PID>() {
            return Err(io::Error::other("Invalid TCP table"));
        }
        let rows = unsafe {
            std::slice::from_raw_parts(table.as_ptr().cast::<u8>().add(offset).cast::<MIB_TCPROW_OWNER_PID>(), count)
        };
        let mut local = None;
        for row in rows {
            if u16::from_be(row.dwLocalPort as u16) != port {
                continue;
            }
            match Ipv4Addr::from(row.dwLocalAddr.to_ne_bytes()) {
                Ipv4Addr::UNSPECIFIED => return Ok(Port::Conflict),
                Ipv4Addr::LOCALHOST if local.is_none() => local = Some(row.dwOwningPid),
                Ipv4Addr::LOCALHOST => return Ok(Port::Conflict),
                _ => {}
            }
        }
        return Ok(match local {
            Some(pid) => Port::Loopback(pid),
            None => Port::Free,
        });
    }
    Err(io::Error::other("TCP table changed during inspection"))
}

pub fn client_bytes(path: &Path) -> io::Result<Vec<u8>> {
    const MAX_CLIENT: usize = 512 * 1024;
    let mut contents = Vec::new();
    File::open(path)?.take((MAX_CLIENT + 1) as u64).read_to_end(&mut contents)?;
    if contents.is_empty() || contents.len() > MAX_CLIENT {
        return Err(io::Error::other("Invalid client entry size"));
    }
    Ok(contents)
}

pub fn matches_client(port: u16, expected: &[u8]) -> bool {
    read_response(port, expected).unwrap_or(false)
}

fn read_response(port: u16, expected: &[u8]) -> io::Result<bool> {
    let deadline = Instant::now() + Duration::from_millis(800);
    let mut stream = TcpStream::connect_timeout(&address(port), Duration::from_millis(300))?;
    stream.set_write_timeout(Some(Duration::from_millis(250)))?;
    write!(stream, "GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n")?;

    const MAX_HEADER: usize = 16 * 1024;
    let mut response = Vec::new();
    let mut chunk = [0_u8; 4096];
    let mut body_offset = None;
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Ok(false);
        }
        stream.set_read_timeout(Some(remaining))?;
        let count = stream.read(&mut chunk)?;
        if count == 0 {
            return Ok(false);
        }
        response.extend_from_slice(&chunk[..count]);
        if body_offset.is_none() {
            if let Some(end) = response.windows(4).position(|part| part == b"\r\n\r\n") {
                if end > MAX_HEADER || !valid_header(&response[..end], expected.len()) {
                    return Ok(false);
                }
                body_offset = Some(end + 4);
            } else if response.len() > MAX_HEADER {
                return Ok(false);
            }
        }
        if let Some(offset) = body_offset {
            let body = &response[offset..];
            if body.len() >= expected.len() {
                return Ok(body == expected);
            }
        }
    }
}

fn valid_header(header: &[u8], length: usize) -> bool {
    let Ok(header) = std::str::from_utf8(header) else { return false; };
    let mut lines = header.split("\r\n");
    let status = lines.next().and_then(|line| line.split_ascii_whitespace().nth(1));
    if status != Some("200") {
        return false;
    }
    let mut content_length = None;
    let mut html = false;
    for (name, value) in lines.filter_map(|line| line.split_once(':')) {
        if name.eq_ignore_ascii_case("content-length") {
            if content_length.is_some() || value.trim().parse::<usize>().ok() != Some(length) {
                return false;
            }
            content_length = Some(length);
        } else if name.eq_ignore_ascii_case("content-type") {
            html = value.split(';').next().is_some_and(|kind| kind.trim().eq_ignore_ascii_case("text/html"));
        } else if name.eq_ignore_ascii_case("transfer-encoding") {
            return false;
        }
    }
    html && content_length.is_some()
}

fn external_entry(pid: u32) -> Option<PathBuf> {
    let powershell = PathBuf::from(std::env::var_os("SystemRoot")?)
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = format!(
        "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); \
         $row=Get-CimInstance -ClassName Win32_Process -Filter 'ProcessId={pid}'; \
         if ($row) {{ [Console]::Write($row.CommandLine) }}"
    );
    // The command line stays in this probe. Diagnostics only report the verified outcome.
    let line = runtime::probe(&powershell, &[
        "-NoLogo".as_ref(), "-NoProfile".as_ref(), "-NonInteractive".as_ref(),
        "-Command".as_ref(), script.as_ref(),
    ]).ok()?;
    let args = parse_windows_args(&line)?;
    let entry = match args.as_slice() {
        [_, entry] => entry,
        [_, flag, entry] if flag == "--env-file-if-exists=.env" => entry,
        _ => return None,
    };
    let path = Path::new(entry);
    path.is_absolute().then(|| dunce::canonicalize(path).ok()).flatten()
}

fn parse_windows_args(line: &str) -> Option<Vec<OsString>> {
    if line.is_empty() {
        return None;
    }
    let wide: Vec<_> = OsString::from(line).encode_wide().chain([0]).collect();
    let mut argc = 0;
    unsafe {
        let parsed = CommandLineToArgvW(PCWSTR(wide.as_ptr()), &mut argc);
        if parsed.is_null() || argc < 1 {
            return None;
        }
        let args = std::slice::from_raw_parts(parsed, argc as usize)
            .iter().map(|arg| OsString::from_wide(arg.as_wide())).collect();
        let _ = LocalFree(Some(HLOCAL(parsed.cast())));
        Some(args)
    }
}

pub fn verify_external(pid: u32, port: u16, node: &Path, entry: &Path, client: &[u8]) -> Option<Process> {
    // Keep the original process handle open through both probes to prevent PID reuse.
    let process = Process::open(pid).ok()?;
    let verified = process.image().as_deref() == Some(node)
        && external_entry(pid).as_deref() == Some(entry)
        && matches_client(port, client)
        && process.exited().is_none()
        && port_state(port).ok() == Some(Port::Loopback(pid));
    verified.then_some(process)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn http_identity_requires_html_with_exact_length_and_no_redirect() {
        let header = b"HTTP/1.1 200 OK\r\ncontent-type: text/html; charset=utf-8\r\nContent-Length: 17";
        assert!(valid_header(header, 17));
        assert!(!valid_header(header, 18));
        assert!(!valid_header(b"HTTP/1.1 302 Found\r\nLocation: http://localhost", 0));
        assert!(!valid_header(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 0\r\nTransfer-Encoding: chunked", 0));
    }

    #[test]
    fn windows_command_line_keeps_spaced_absolute_entry() {
        let args = parse_windows_args(r#""I:\Node install\node.exe" --env-file-if-exists=.env "I:\An OpenDots install\dist\server\server\index.js""#).unwrap();
        assert_eq!(args.len(), 3);
        assert_eq!(args[2], r"I:\An OpenDots install\dist\server\server\index.js");
    }
}

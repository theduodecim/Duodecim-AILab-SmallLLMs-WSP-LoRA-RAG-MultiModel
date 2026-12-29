use std::{
    collections::BTreeMap,
    ffi::{OsStr, OsString},
    fs::File,
    io::{self, Read},
    mem::{size_of, size_of_val},
    os::windows::{
        ffi::{OsStrExt, OsStringExt},
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
};
use windows::{
    core::{BOOL, PCWSTR, PWSTR},
    Win32::{
        Foundation::{SetHandleInformation, HANDLE, HANDLE_FLAG_INHERIT, HANDLE_FLAGS, WAIT_OBJECT_0},
        Security::SECURITY_ATTRIBUTES,
        System::{
            Console::{
                AttachConsole, FreeConsole, GenerateConsoleCtrlEvent, GetConsoleProcessList,
                SetConsoleCtrlHandler, CTRL_C_EVENT,
            },
            JobObjects::{
                CreateJobObjectW, IsProcessInJob, QueryInformationJobObject, SetInformationJobObject,
                TerminateJobObject, JobObjectBasicAccountingInformation, JobObjectExtendedLimitInformation,
                JOBOBJECT_BASIC_ACCOUNTING_INFORMATION, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
            Pipes::CreatePipe,
            Threading::{
                CreateProcessW, DeleteProcThreadAttributeList, GetExitCodeProcess,
                InitializeProcThreadAttributeList, OpenProcess, QueryFullProcessImageNameW,
                UpdateProcThreadAttribute, WaitForSingleObject, CREATE_NEW_CONSOLE,
                CREATE_UNICODE_ENVIRONMENT, EXTENDED_STARTUPINFO_PRESENT, LPPROC_THREAD_ATTRIBUTE_LIST,
                PROCESS_CREATION_FLAGS, PROCESS_INFORMATION, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION, PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
                PROC_THREAD_ATTRIBUTE_JOB_LIST, STARTF_USESHOWWINDOW, STARTF_USESTDHANDLES,
                STARTUPINFOEXW,
            },
        },
        UI::WindowsAndMessaging::SW_HIDE,
    },
};

fn handle(value: &OwnedHandle) -> HANDLE {
    HANDLE(value.as_raw_handle())
}

fn own(raw: HANDLE) -> OwnedHandle {
    // The Win32 callers transfer ownership only after a successful creation.
    unsafe { OwnedHandle::from_raw_handle(raw.0) }
}

fn nul_terminated(value: &OsStr) -> Vec<u16> {
    value.encode_wide().chain([0]).collect()
}

fn command_line(args: &[&OsStr]) -> Vec<u16> {
    let quote = u16::from(b'"');
    let slash = u16::from(b'\\');
    let mut result = Vec::new();
    for (index, arg) in args.iter().enumerate() {
        if index > 0 {
            result.push(u16::from(b' '));
        }
        result.push(quote);
        let mut slashes = 0;
        for unit in arg.encode_wide() {
            if unit == slash {
                slashes += 1;
                continue;
            }
            result.extend(std::iter::repeat_n(slash, if unit == quote { slashes * 2 + 1 } else { slashes }));
            result.push(unit);
            slashes = 0;
        }
        result.extend(std::iter::repeat_n(slash, slashes * 2));
        result.push(quote);
    }
    result.push(0);
    result
}

fn environment(overrides: &[(&str, OsString)], isolated: bool) -> Vec<u16> {
    const SYSTEM: &[&str] = &["SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "PATH", "USERPROFILE",
        "LOCALAPPDATA", "APPDATA", "TEMP", "TMP", "COMSPEC", "PATHEXT", "PROGRAMFILES",
        "PROGRAMFILES(X86)", "PROGRAMW6432", "PROGRAMDATA", "COMMONPROGRAMFILES",
        "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432", "ALLUSERSPROFILE",
        "HOMEDRIVE", "HOMEPATH", "USERDOMAIN", "COMPUTERNAME",
        "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS"];
    let mut values: BTreeMap<_, _> = std::env::vars_os()
        .map(|(key, value)| (key.to_string_lossy().to_uppercase(), (key, value)))
        .filter(|(key, _)| !isolated || SYSTEM.contains(&key.as_str()))
        .collect();
    for (key, value) in overrides {
        values.insert(key.to_uppercase(), (OsString::from(key), value.clone()));
    }
    let mut block = Vec::new();
    for (key, value) in values.values() {
        block.extend(key.encode_wide());
        block.push(u16::from(b'='));
        block.extend(value.encode_wide());
        block.push(0);
    }
    block.push(0);
    block
}

struct Attributes {
    _buffer: Vec<usize>,
    list: LPPROC_THREAD_ATTRIBUTE_LIST,
}

impl Attributes {
    fn new(count: u32) -> windows::core::Result<Self> {
        let mut size = 0;
        unsafe { let _ = InitializeProcThreadAttributeList(None, count, Some(0), &mut size); }
        let mut buffer = vec![0_usize; size.div_ceil(size_of::<usize>())];
        let list = LPPROC_THREAD_ATTRIBUTE_LIST(buffer.as_mut_ptr().cast());
        unsafe { InitializeProcThreadAttributeList(Some(list), count, Some(0), &mut size)?; }
        Ok(Self { _buffer: buffer, list })
    }

    fn handles(&self, attribute: u32, handles: &[HANDLE]) -> windows::core::Result<()> {
        unsafe {
            UpdateProcThreadAttribute(self.list, 0, attribute as usize,
                Some(handles.as_ptr().cast()), size_of_val(handles), None, None)
        }
    }
}

impl Drop for Attributes {
    fn drop(&mut self) {
        unsafe { DeleteProcThreadAttributeList(self.list); }
    }
}

fn pipe(inherit_read: bool) -> windows::core::Result<(OwnedHandle, OwnedHandle)> {
    let attributes = SECURITY_ATTRIBUTES {
        nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
        bInheritHandle: true.into(),
        ..Default::default()
    };
    let (mut read, mut write) = (HANDLE::default(), HANDLE::default());
    unsafe { CreatePipe(&mut read, &mut write, Some(&attributes), 0)?; }
    let (read, write) = (own(read), own(write));
    let parent = handle(if inherit_read { &write } else { &read });
    unsafe { SetHandleInformation(parent, HANDLE_FLAG_INHERIT.0, HANDLE_FLAGS(0))?; }
    Ok((read, write))
}

pub struct Process(OwnedHandle);

impl Process {
    pub fn open(pid: u32) -> windows::core::Result<Self> {
        unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | windows::Win32::System::Threading::PROCESS_SYNCHRONIZE, false, pid) }
            .map(|result| Self(own(result)))
    }

    pub fn image(&self) -> Option<PathBuf> {
        let mut path = vec![0_u16; 32_768];
        let mut length = path.len() as u32;
        unsafe { QueryFullProcessImageNameW(handle(&self.0), PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut length) }.ok()?;
        dunce::canonicalize(PathBuf::from(OsString::from_wide(&path[..length as usize]))).ok()
    }

    pub fn exited(&self) -> Option<u32> {
        if unsafe { WaitForSingleObject(handle(&self.0), 0) } != WAIT_OBJECT_0 {
            return None;
        }
        let mut code = 0;
        unsafe { GetExitCodeProcess(handle(&self.0), &mut code) }.ok()?;
        Some(code)
    }
}

pub struct Managed {
    job: OwnedHandle,
    pub process: Process,
    pid: u32,
    clue: Arc<Mutex<Option<&'static str>>>,
    controller_stdin: Option<OwnedHandle>,
}

impl Managed {
    pub fn start(executable: &Path, args: &[&OsStr], cwd: &Path, env: &[(&str, OsString)])
        -> windows::core::Result<Self>
    {
        Self::start_with_environment(executable, args, cwd, env, false)
    }

    pub fn start_isolated(executable: &Path, args: &[&OsStr], cwd: &Path, env: &[(&str, OsString)])
        -> windows::core::Result<Self>
    {
        Self::start_with_environment(executable, args, cwd, env, true)
    }

    fn start_with_environment(executable: &Path, args: &[&OsStr], cwd: &Path, env: &[(&str, OsString)], isolated: bool)
        -> windows::core::Result<Self>
    {
        let job = own(unsafe { CreateJobObjectW(None, PCWSTR::null())? });
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        unsafe {
            SetInformationJobObject(handle(&job), JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(), size_of_val(&limits) as u32)?;
        }

        let (stdin, input) = pipe(true)?;
        let (output, stdout) = pipe(false)?;
        let jobs = [handle(&job)];
        let inherited = [handle(&stdin), handle(&stdout)];
        let attributes = Attributes::new(2)?;
        attributes.handles(PROC_THREAD_ATTRIBUTE_JOB_LIST, &jobs)?;
        attributes.handles(PROC_THREAD_ATTRIBUTE_HANDLE_LIST, &inherited)?;

        let mut startup = STARTUPINFOEXW::default();
        startup.StartupInfo.cb = size_of_val(&startup) as u32;
        startup.StartupInfo.dwFlags = STARTF_USESHOWWINDOW | STARTF_USESTDHANDLES;
        startup.StartupInfo.wShowWindow = SW_HIDE.0 as u16;
        startup.StartupInfo.hStdInput = inherited[0];
        startup.StartupInfo.hStdOutput = inherited[1];
        startup.StartupInfo.hStdError = inherited[1];
        startup.lpAttributeList = attributes.list;

        let argv: Vec<_> = std::iter::once(executable.as_os_str()).chain(args.iter().copied()).collect();
        let mut line = command_line(&argv);
        let program = nul_terminated(executable.as_os_str());
        let directory = nul_terminated(cwd.as_os_str());
        let environment = environment(env, isolated);
        let mut info = PROCESS_INFORMATION::default();
        let flags: PROCESS_CREATION_FLAGS =
            CREATE_NEW_CONSOLE | CREATE_UNICODE_ENVIRONMENT | EXTENDED_STARTUPINFO_PRESENT;
        // The OS assigns the job before the first instruction runs. The inherited
        // handle list excludes the job itself, so a launcher crash closes it.
        unsafe {
            CreateProcessW(PCWSTR(program.as_ptr()), Some(PWSTR(line.as_mut_ptr())), None, None,
                true, flags, Some(environment.as_ptr().cast()), PCWSTR(directory.as_ptr()),
                &startup.StartupInfo, &mut info)?;
        }
        drop(own(info.hThread));
        let process = Process(own(info.hProcess));
        drop((stdin, stdout));
        let controller_stdin = isolated.then_some(input);
        let clue = Arc::new(Mutex::new(None));
        let output_clue = Arc::clone(&clue);
        thread::spawn(move || drain_output(File::from(output), &output_clue));
        Ok(Self { job, process, pid: info.dwProcessId, clue, controller_stdin })
    }

    pub fn contains(&self, process: &Process) -> bool {
        let mut member = BOOL(0);
        unsafe { IsProcessInJob(handle(&process.0), Some(handle(&self.job)), &mut member) }.is_ok()
            && member.as_bool()
    }

    pub fn close_controller_input(&mut self) {
        drop(self.controller_stdin.take());
    }

    pub fn empty(&self) -> bool {
        let mut info = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
        unsafe {
            QueryInformationJobObject(Some(handle(&self.job)), JobObjectBasicAccountingInformation,
                (&mut info as *mut JOBOBJECT_BASIC_ACCOUNTING_INFORMATION).cast(),
                size_of_val(&info) as u32, None)
        }.is_ok() && info.ActiveProcesses == 0
    }

    pub fn terminate(&self) {
        let _ = unsafe { TerminateJobObject(handle(&self.job), 1) };
    }

    pub fn clue(&self) -> Option<&'static str> {
        self.clue.lock().ok().and_then(|clue| *clue)
    }

    pub fn interrupt(&self, listener: Option<u32>) -> bool {
        let pid = listener.unwrap_or(self.pid);
        let Ok(target) = Process::open(pid) else { return false; };
        if !self.contains(&target) || target.exited().is_some() {
            return false;
        }
        if unsafe { AttachConsole(pid) }.is_err() {
            return false;
        }
        let sent = (|| {
            let mut processes = [0_u32; 64];
            let count = unsafe { GetConsoleProcessList(&mut processes) } as usize;
            let attached = processes.get(..count).filter(|members| members.contains(&pid))?;
            let all_owned = attached.iter().all(|member| {
                *member == std::process::id()
                    || Process::open(*member).is_ok_and(|member| self.contains(&member))
            });
            if !all_owned {
                return None;
            }
            unsafe {
                SetConsoleCtrlHandler(None, true).ok()?;
                GenerateConsoleCtrlEvent(CTRL_C_EVENT, 0).ok()
            }
        })().is_some();
        let _ = unsafe { FreeConsole() };
        sent
    }
}

fn drain_output(mut input: impl Read, clue: &Mutex<Option<&'static str>>) {
    const MARKERS: &[(&[u8], &str)] = &[
        (b"EADDRINUSE", "El proceso informó un puerto ocupado."),
        (b"ERR_MODULE_NOT_FOUND", "El proceso informó una dependencia faltante."),
        (b"SQLITE_CANTOPEN", "El proceso informó un error al abrir SQLite."),
    ];
    let mut buffer = [0_u8; 4096];
    let mut tail = Vec::new();
    while let Ok(length @ 1..) = input.read(&mut buffer) {
        tail.extend_from_slice(&buffer[..length]);
        for (marker, message) in MARKERS {
            if tail.windows(marker.len()).any(|part| part == *marker) {
                if let Ok(mut clue) = clue.lock() {
                    *clue = Some(message);
                }
            }
        }
        tail.drain(..tail.len().saturating_sub(32));
    }
}

pub fn npm_environment(node: &Path) -> io::Result<Vec<(&'static str, OsString)>> {
    let inherited = std::env::var_os("PATH").unwrap_or_default();
    let path = std::env::join_paths(node.parent().into_iter().map(Path::to_path_buf)
        .chain(std::env::split_paths(&inherited))).map_err(io::Error::other)?;
    Ok(vec![
        ("PATH", path),
        ("NPM_CONFIG_OFFLINE", "true".into()),
        ("NPM_CONFIG_UPDATE_NOTIFIER", "false".into()),
        ("NPM_CONFIG_IGNORE_SCRIPTS", "true".into()),
        ("NPM_CONFIG_LOGS_MAX", "0".into()),
    ])
}

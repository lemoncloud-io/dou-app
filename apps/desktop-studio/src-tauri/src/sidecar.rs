use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use crate::logs::Sink;
use crate::profile::Paths;

const POLL: Duration = Duration::from_millis(100);
const STABLE_AFTER: Duration = Duration::from_secs(60);
const MAX_FAILURES: u32 = 8;
const MAX_DELAY: Duration = Duration::from_secs(30);
const ATTACHED_CHECK: Duration = Duration::from_secs(2);
const SERVICE_WAIT: Duration = Duration::from_secs(35);
const SERVICE_POLL: Duration = Duration::from_millis(250);
const TAIL_LINES: usize = 20;
const DRAIN_WAIT: Duration = Duration::from_secs(1);
const STOP_WAIT: Duration = Duration::from_secs(5);
const STOP_POLL: Duration = Duration::from_millis(20);

pub const NO_SERVER: &str = "no_server";
pub const NO_DEV_PRESET: &str = "This build has no dev preset. Use --env-file.";
pub const MISSING_SERVER: &str = "This build has no server address for the ";

pub fn unconfigured<'a>(lines: impl IntoIterator<Item = &'a String>) -> Option<&'a str> {
    lines
        .into_iter()
        .map(|line| line.trim())
        .find(|line| line.contains(NO_DEV_PRESET) || line.contains(MISSING_SERVER))
}

pub fn failure_reason(message: &str) -> Option<&'static str> {
    message
        .strip_prefix(NO_SERVER)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(':'))
        .then_some(NO_SERVER)
}

pub type Served = Box<dyn Fn() -> bool + Send + Sync>;
pub type Log = Box<dyn Fn(&str) + Send + Sync>;
pub type Hook = Box<dyn Fn() + Send + Sync>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Spec {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
}

pub const PUSH_ENV: &str = "DOU_PUSH";

fn executable_name() -> &'static str {
    if cfg!(windows) { "dou.exe" } else { "dou" }
}

fn profile_args(paths: &Paths, command: &str) -> Vec<String> {
    let mut args = vec!["--profile".to_string(), paths.root().display().to_string()];
    if paths.stage() != "prod" {
        args.push("--dev".to_string());
    }
    if paths.dou_env().is_file() {
        args.push("--env-file".to_string());
        args.push(paths.dou_env().display().to_string());
    }
    args.push("--parent-pipe".to_string());
    args.push(command.to_string());
    args
}

pub fn locate(
    paths: &Paths,
    exe_dir: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    command: &str,
) -> Option<Spec> {
    let mut spec = program(exe_dir, env, profile_args(paths, command))?;
    if paths.stage() != crate::bridge::build_stage() || crate::studio::local_server::applied(paths)
    {
        spec.env.push((PUSH_ENV.to_string(), "off".to_string()));
    }
    Some(spec)
}

pub fn program(
    exe_dir: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    tail: Vec<String>,
) -> Option<Spec> {
    if let Some(script) = env("DOU_CLI_NODE_SCRIPT") {
        let mut args = vec![script];
        args.extend(tail);
        return Some(Spec {
            program: PathBuf::from(env("DOU_CLI_NODE").unwrap_or_else(|| "node".to_string())),
            args,
            env: Vec::new(),
        });
    }
    let program = env("DOU_CLI_BIN")
        .map(PathBuf::from)
        .unwrap_or_else(|| exe_dir.join(executable_name()));
    program.is_file().then_some(Spec {
        program,
        args: tail,
        env: Vec::new(),
    })
}

pub fn debug_env(name: &str) -> Option<String> {
    cfg!(debug_assertions)
        .then(|| std::env::var(name).ok())
        .flatten()
}

pub fn beside_app(tail: Vec<String>) -> Option<Spec> {
    let exe = std::env::current_exe().ok()?;
    program(exe.parent()?, &debug_env, tail)
}

pub fn serve_spec(paths: &Paths) -> Option<Spec> {
    let exe = std::env::current_exe().ok()?;
    locate(paths, exe.parent()?, &debug_env, "serve")
}

fn served_by(plist: &str) -> Option<PathBuf> {
    let (_, after) = plist.split_once("<string>--profile</string>")?;
    let (_, value) = after.split_once("<string>")?;
    let (root, _) = value.split_once("</string>")?;
    let root = root
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&");
    Some(PathBuf::from(root))
}

pub fn service_registered(home: &Path, paths: &Paths) -> bool {
    let Ok(files) = std::fs::read_dir(home.join("Library/LaunchAgents")) else {
        return false;
    };
    files
        .flatten()
        .map(|file| file.path())
        .filter(|file| file.extension().is_some_and(|kind| kind == "plist"))
        .filter_map(|file| std::fs::read_to_string(file).ok())
        .filter_map(|plist| served_by(&plist))
        .any(|root| crate::studio::profiles::same(&root, paths.root()))
}

#[derive(Debug, Default)]
pub struct Backoff {
    failures: u32,
}

impl Backoff {
    pub fn next(&mut self, ran: Duration) -> Option<Duration> {
        if ran >= STABLE_AFTER {
            self.failures = 0;
        }
        self.failures += 1;
        if self.failures > MAX_FAILURES {
            return None;
        }
        Some((Duration::from_secs(1) * (1 << (self.failures - 1).min(5))).min(MAX_DELAY))
    }

    pub fn reset(&mut self) {
        self.failures = 0;
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Status {
    Starting,
    Running,
    Attached,
    Failed(String),
    Stopped,
}

type Tail = Arc<Mutex<VecDeque<String>>>;

struct Shared {
    spec: Mutex<Spec>,
    sink: Arc<Sink>,
    log: Log,
    served: Served,
    expected: Served,
    stop: AtomicBool,
    reset: AtomicBool,
    status: Mutex<Status>,
    unconfigured: Mutex<Option<Hook>>,
}

impl Shared {
    fn set(&self, status: Status) {
        *self.status.lock().unwrap_or_else(|p| p.into_inner()) = status;
    }

    fn halted(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }
}

pub struct Sidecar {
    shared: Arc<Shared>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

fn for_each_line(stream: impl Read, mut each: impl FnMut(String)) {
    let mut reader = BufReader::new(stream);
    let mut buffer = Vec::new();
    loop {
        buffer.clear();
        match reader.read_until(b'\n', &mut buffer) {
            Ok(0) | Err(_) => return,
            Ok(_) => each(
                String::from_utf8_lossy(&buffer)
                    .trim_end_matches(['\n', '\r'])
                    .to_string(),
            ),
        }
    }
}

fn keep(tail: &Tail, line: &str) {
    let mut lines = tail.lock().unwrap_or_else(|p| p.into_inner());
    if lines.len() == TAIL_LINES {
        lines.pop_front();
    }
    lines.push_back(line.to_string());
}

fn pipe_lines(
    sink: &Arc<Sink>,
    tail: &Tail,
    level: &'static str,
    stream: impl Read + Send + 'static,
) -> JoinHandle<()> {
    let sink = Arc::clone(sink);
    let tail = Arc::clone(tail);
    std::thread::spawn(move || {
        for_each_line(stream, |line| {
            keep(&tail, &line);
            sink.stamped(level, &line);
        });
    })
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn command(spec: &Spec, stdin: Stdio) -> Command {
    let mut command = Command::new(&spec.program);
    command
        .args(&spec.args)
        .envs(spec.env.iter().map(|(key, value)| (key, value)))
        .stdin(stdin)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(unix)]
    command.env("PATH", crate::user_path::for_children());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

#[derive(Debug)]
pub struct Finished {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

fn read_all(stream: Option<impl Read + Send + 'static>) -> JoinHandle<String> {
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(mut stream) = stream {
            let _ = stream.read_to_end(&mut bytes);
        }
        String::from_utf8_lossy(&bytes).into_owned()
    })
}

pub fn run_once(spec: &Spec, limit: Duration) -> Result<Finished, String> {
    let mut child = command(spec, Stdio::null())
        .spawn()
        .map_err(|e| format!("{}: {e}", spec.program.display()))?;
    let stdout = read_all(child.stdout.take());
    let stderr = read_all(child.stderr.take());
    let deadline = Instant::now() + limit;
    let status = loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => break status,
            None if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!(
                    "{} did not finish in {}s",
                    spec.program.display(),
                    limit.as_secs()
                ));
            }
            None => std::thread::sleep(POLL),
        }
    };
    Ok(Finished {
        success: status.success(),
        stdout: stdout.join().unwrap_or_default(),
        stderr: stderr.join().unwrap_or_default(),
    })
}

struct Running {
    child: Child,
    tail: Tail,
    readers: Vec<JoinHandle<()>>,
}

impl Running {
    fn last_lines(self) -> Vec<String> {
        let until = Instant::now() + DRAIN_WAIT;
        while self.readers.iter().any(|reader| !reader.is_finished()) && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(10));
        }
        let lines = self.tail.lock().unwrap_or_else(|p| p.into_inner());
        lines.iter().cloned().collect()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Ended {
    Exited,
    Killed,
}

fn end_child(child: &mut Child, limit: Duration) -> Ended {
    drop(child.stdin.take());
    let deadline = Instant::now() + limit;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return Ended::Exited,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(STOP_POLL),
            _ => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    Ended::Killed
}

fn spawn(spec: &Spec, sink: &Arc<Sink>) -> std::io::Result<Running> {
    let mut child = command(spec, Stdio::piped()).spawn()?;
    let tail: Tail = Arc::new(Mutex::new(VecDeque::with_capacity(TAIL_LINES)));
    let mut readers = Vec::new();
    if let Some(out) = child.stdout.take() {
        readers.push(pipe_lines(sink, &tail, "out", out));
    }
    if let Some(err) = child.stderr.take() {
        readers.push(pipe_lines(sink, &tail, "err", err));
    }
    Ok(Running {
        child,
        tail,
        readers,
    })
}

fn wait_for_reset(shared: &Shared) {
    while !shared.halted() && !shared.reset.load(Ordering::SeqCst) {
        std::thread::sleep(POLL);
    }
}

fn restarting(shared: &Shared) -> bool {
    shared.reset.load(Ordering::SeqCst)
}

fn sleep_unless_halted(shared: &Shared, total: Duration) {
    let end = Instant::now() + total;
    while Instant::now() < end && !shared.halted() && !shared.reset.load(Ordering::SeqCst) {
        std::thread::sleep(POLL);
    }
}

fn wait_for_service(shared: &Shared, limit: Duration) -> bool {
    let end = Instant::now() + limit;
    while Instant::now() < end && !shared.halted() {
        shared.reset.store(false, Ordering::SeqCst);
        if (shared.served)() {
            return true;
        }
        if !(shared.expected)() {
            (shared.log)("the background service was removed; starting our own");
            return false;
        }
        std::thread::sleep(SERVICE_POLL);
    }
    if !shared.halted() {
        (shared.log)("the background service did not come back; starting our own");
    }
    false
}

fn supervise(shared: Arc<Shared>) {
    let mut backoff = Backoff::default();
    while !shared.stop.load(Ordering::SeqCst) {
        if shared.reset.swap(false, Ordering::SeqCst) {
            backoff.reset();
        }
        if (shared.served)() {
            (shared.log)("another dou already serves this profile; attaching to it");
            shared.set(Status::Attached);
            backoff.reset();
            while !shared.halted() && !restarting(&shared) && (shared.served)() {
                sleep_unless_halted(&shared, ATTACHED_CHECK);
            }
            if shared.halted() || restarting(&shared) {
                continue;
            }
            if (shared.expected)() {
                (shared.log)("the attached dou stopped; waiting for the background service");
                shared.set(Status::Starting);
                wait_for_service(&shared, SERVICE_WAIT);
                continue;
            }
            (shared.log)("the attached dou stopped; starting our own");
            continue;
        }
        let started = Instant::now();
        shared.set(Status::Starting);
        let spec = shared
            .spec
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone();
        let mut last_lines = Vec::new();
        match spawn(&spec, &shared.sink) {
            Ok(mut running) => {
                shared.set(Status::Running);
                loop {
                    if shared.halted() || restarting(&shared) {
                        if end_child(&mut running.child, STOP_WAIT) == Ended::Killed {
                            (shared.log)(&format!(
                                "dou did not stop within {}s of its parent pipe closing; killed it",
                                STOP_WAIT.as_secs()
                            ));
                        }
                        break;
                    }
                    match running.child.try_wait() {
                        Ok(None) => std::thread::sleep(POLL),
                        Ok(Some(status)) => {
                            (shared.log)(&format!("dou exited: {status}"));
                            last_lines = running.last_lines();
                            break;
                        }
                        Err(error) => {
                            (shared.log)(&format!("dou wait failed: {error}"));
                            break;
                        }
                    }
                }
            }
            Err(error) => (shared.log)(&format!("dou did not start: {error}")),
        }
        if shared.halted() || restarting(&shared) {
            continue;
        }
        if let Some(line) = unconfigured(&last_lines) {
            (shared.log)(
                "dou has no server address for this profile's stage; it is not restarted until the profile gets an env file",
            );
            shared.set(Status::Failed(format!("{NO_SERVER}: {line}")));
            if let Some(hook) = shared
                .unconfigured
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .as_ref()
            {
                hook();
            }
            wait_for_reset(&shared);
            continue;
        }
        match backoff.next(started.elapsed()) {
            Some(delay) => {
                shared.set(Status::Failed("dou stopped; restarting".to_string()));
                sleep_unless_halted(&shared, delay);
            }
            None => {
                let message = "dou keeps stopping; see logs/node.log".to_string();
                (shared.log)(&message);
                shared.set(Status::Failed(message));
                wait_for_reset(&shared);
            }
        }
    }
    shared.set(Status::Stopped);
}

impl Sidecar {
    pub fn start(spec: Spec, sink: Arc<Sink>, log: Log, served: Served, expected: Served) -> Self {
        let shared = Arc::new(Shared {
            spec: Mutex::new(spec),
            sink,
            log,
            served,
            expected,
            stop: AtomicBool::new(false),
            reset: AtomicBool::new(false),
            status: Mutex::new(Status::Starting),
            unconfigured: Mutex::new(None),
        });
        let worker = {
            let shared = Arc::clone(&shared);
            std::thread::spawn(move || supervise(shared))
        };
        Self {
            shared,
            worker: Mutex::new(Some(worker)),
        }
    }

    pub fn status(&self) -> Status {
        self.shared
            .status
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    pub fn when_unconfigured(&self, hook: Hook) {
        let already =
            matches!(self.status(), Status::Failed(message) if failure_reason(&message).is_some());
        if already {
            hook();
        }
        *self
            .shared
            .unconfigured
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = Some(hook);
    }

    pub fn restart(&self, spec: Spec) {
        *self.shared.spec.lock().unwrap_or_else(|p| p.into_inner()) = spec;
        self.shared.reset.store(true, Ordering::SeqCst);
    }

    pub fn stop(&self) {
        self.shared.stop.store(true, Ordering::SeqCst);
        let worker = self.worker.lock().unwrap_or_else(|p| p.into_inner()).take();
        if let Some(worker) = worker {
            let _ = worker.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths() -> (tempfile::TempDir, Paths) {
        let dir = tempfile::tempdir().expect("temp dir");
        let paths = Paths::new(dir.path());
        (dir, paths)
    }

    #[cfg(unix)]
    fn sink(paths: &Paths) -> Arc<Sink> {
        Arc::new(Sink::new(
            paths.root().join("node.log"),
            crate::logs::MAX_BYTES,
            crate::logs::KEEP,
        ))
    }

    #[test]
    fn the_backoff_doubles_to_a_cap_gives_up_and_forgets_a_stable_run() {
        let mut backoff = Backoff::default();
        let delays: Vec<_> = (0..8).map(|_| backoff.next(Duration::ZERO)).collect();
        assert_eq!(delays[0], Some(Duration::from_secs(1)));
        assert_eq!(delays[1], Some(Duration::from_secs(2)));
        assert_eq!(delays[5], Some(Duration::from_secs(30)));
        assert_eq!(backoff.next(Duration::ZERO), None);
        assert_eq!(backoff.next(STABLE_AFTER), Some(Duration::from_secs(1)));
    }

    #[test]
    fn locate_prefers_the_node_script_then_the_binary_then_the_one_beside_the_app() {
        let (dir, paths) = paths();
        let none = |_: &str| None;
        assert_eq!(locate(&paths, dir.path(), &none, "serve"), None);

        let script = |key: &str| (key == "DOU_CLI_NODE_SCRIPT").then(|| "/x/main.mjs".to_string());
        let spec = locate(&paths, dir.path(), &script, "serve").expect("script");
        assert_eq!(spec.program, PathBuf::from("node"));
        assert_eq!(spec.args[0], "/x/main.mjs");
        assert_eq!(spec.args[1], "--profile");
        assert_eq!(spec.args.last().map(String::as_str), Some("serve"));

        std::fs::write(dir.path().join(executable_name()), "").expect("write");
        let beside = locate(&paths, dir.path(), &none, "serve").expect("beside");
        assert_eq!(beside.program, dir.path().join(executable_name()));
        assert!(!beside.args.contains(&"--env-file".to_string()));

        std::fs::write(paths.dou_env(), "").expect("env");
        let with_env = locate(&paths, dir.path(), &none, "serve").expect("env");
        assert!(with_env.args.contains(&"--env-file".to_string()));

        let dev = with_env.args.contains(&"--dev".to_string());
        assert_eq!(dev, paths.stage() != "prod");
    }

    #[cfg(unix)]
    #[test]
    fn a_one_shot_run_returns_its_output_and_is_killed_at_the_limit() {
        let done = run_once(
            &script("echo out; echo err >&2; exit 3"),
            Duration::from_secs(5),
        )
        .expect("ran");
        assert!(!done.success);
        assert_eq!(done.stdout.trim(), "out");
        assert_eq!(done.stderr.trim(), "err");
        let slow = run_once(&script("sleep 5"), Duration::from_millis(300));
        assert!(slow.expect_err("timed out").contains("did not finish"));
    }

    #[test]
    fn lines_survive_bytes_that_are_not_utf8() {
        let mut seen = Vec::new();
        for_each_line(&b"bad \xff byte\r\nnext\n"[..], |line| seen.push(line));
        assert_eq!(seen, ["bad \u{fffd} byte", "next"]);
    }

    #[cfg(unix)]
    fn script(body: &str) -> Spec {
        Spec {
            program: PathBuf::from("sh"),
            args: vec!["-c".to_string(), body.to_string()],
            env: Vec::new(),
        }
    }

    #[cfg(unix)]
    #[test]
    fn the_sidecar_starts_and_stops_its_child() {
        let (_dir, paths) = paths();
        let marker = paths.root().join("starts");
        let spec = script(&format!("echo x >> {}; cat >/dev/null", marker.display()));
        let sidecar = Sidecar::start(
            spec,
            sink(&paths),
            Box::new(|_| {}),
            Box::new(|| false),
            Box::new(|| false),
        );
        let end = Instant::now() + Duration::from_secs(5);
        while !marker.exists() && Instant::now() < end {
            std::thread::sleep(POLL);
        }
        assert!(marker.exists());
        assert_eq!(sidecar.status(), Status::Running);
        sidecar.stop();
        assert_eq!(sidecar.status(), Status::Stopped);
    }

    #[cfg(unix)]
    #[test]
    fn a_child_that_exits_when_asked_is_not_killed() {
        let mut child = command(&script("cat >/dev/null; exit 0"), Stdio::piped())
            .spawn()
            .expect("spawn");
        let started = Instant::now();
        assert_eq!(end_child(&mut child, Duration::from_secs(5)), Ended::Exited);
        assert!(started.elapsed() < Duration::from_secs(2));
        assert!(child.try_wait().expect("wait").is_some_and(|s| s.success()));
    }

    #[cfg(unix)]
    #[test]
    fn a_child_that_ignores_the_ask_is_killed_at_the_limit() {
        let mut child = command(
            &script("trap '' TERM HUP; exec 0</dev/null; exec sleep 30"),
            Stdio::piped(),
        )
        .spawn()
        .expect("spawn");
        let started = Instant::now();
        assert_eq!(
            end_child(&mut child, Duration::from_millis(300)),
            Ended::Killed
        );
        let took = started.elapsed();
        assert!(took >= Duration::from_millis(300) && took < Duration::from_secs(3));
        assert!(
            child
                .try_wait()
                .expect("wait")
                .is_some_and(|s| !s.success())
        );
    }

    #[test]
    fn the_no_server_phrases_are_the_ones_the_dou_command_prints() {
        let presets = include_str!("../../../cli/src/stage/presets.ts");
        assert!(presets.contains(&format!("export const NO_DEV_PRESET = '{NO_DEV_PRESET}';")));
        assert!(presets.contains(&format!("`{MISSING_SERVER}${{stage}} stage.")));
    }

    #[test]
    fn the_studio_build_checks_for_the_same_phrases() {
        let workflow = include_str!("../../../../.github/workflows/build-desktop-studio.yml");
        assert!(workflow.contains(&format!(
            "-e '{}'",
            NO_DEV_PRESET.trim_end_matches(". Use --env-file.")
        )));
        assert!(workflow.contains(&format!("-e '{MISSING_SERVER}'")));
    }

    #[test]
    fn a_no_server_exit_is_told_from_any_other() {
        let lines = |items: &[&str]| items.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(
            unconfigured(&lines(&["boot", NO_DEV_PRESET])),
            Some(NO_DEV_PRESET)
        );
        let missing = format!("{MISSING_SERVER}dev stage. Pass --env-file with VITE_DOU_ENDPOINT.");
        assert_eq!(
            unconfigured(&lines(&[&format!("  {missing}  ")])),
            Some(missing.as_str())
        );
        assert_eq!(unconfigured(&lines(&["TypeError: boom", "exit 1"])), None);
        assert_eq!(failure_reason("no_server: x"), Some(NO_SERVER));
        assert_eq!(
            failure_reason("dou keeps stopping; see logs/node.log"),
            None
        );
        assert_eq!(failure_reason("no_serverless"), None);
    }

    #[cfg(unix)]
    fn wait_until(what: impl Fn() -> bool) -> bool {
        let end = Instant::now() + Duration::from_secs(10);
        while !what() && Instant::now() < end {
            std::thread::sleep(POLL);
        }
        what()
    }

    #[cfg(unix)]
    #[test]
    fn a_no_server_exit_is_not_restarted_until_the_spec_changes() {
        let (_dir, paths) = paths();
        let marker = paths.root().join("starts");
        let spec = script(&format!(
            "echo x >> {}; echo '{NO_DEV_PRESET}' >&2; exit 2",
            marker.display()
        ));
        let sidecar = Sidecar::start(
            spec,
            sink(&paths),
            Box::new(|_| {}),
            Box::new(|| false),
            Box::new(|| false),
        );
        assert!(wait_until(|| marker.exists()));
        assert!(wait_until(|| matches!(sidecar.status(), Status::Failed(_))));
        let Status::Failed(message) = sidecar.status() else {
            unreachable!()
        };
        assert_eq!(failure_reason(&message), Some(NO_SERVER));
        assert!(message.ends_with(NO_DEV_PRESET));
        let told = Arc::new(AtomicBool::new(false));
        let seen = Arc::clone(&told);
        sidecar.when_unconfigured(Box::new(move || seen.store(true, Ordering::SeqCst)));
        assert!(told.load(Ordering::SeqCst));
        std::thread::sleep(Duration::from_millis(2500));
        let starts = || {
            std::fs::read_to_string(&marker)
                .unwrap_or_default()
                .lines()
                .count()
        };
        assert_eq!(starts(), 1);

        sidecar.restart(script(&format!(
            "echo x >> {}; cat >/dev/null",
            marker.display()
        )));
        assert!(wait_until(
            || starts() == 2 && sidecar.status() == Status::Running
        ));
        sidecar.stop();
        assert_eq!(sidecar.status(), Status::Stopped);
    }

    #[cfg(unix)]
    #[test]
    fn a_restart_replaces_a_running_child_with_the_new_spec() {
        let (_dir, paths) = paths();
        let first = paths.root().join("first");
        let second = paths.root().join("second");
        let sidecar = Sidecar::start(
            script(&format!("touch {}; cat >/dev/null", first.display())),
            sink(&paths),
            Box::new(|_| {}),
            Box::new(|| false),
            Box::new(|| false),
        );
        assert!(wait_until(|| first.exists()));
        sidecar.restart(script(&format!(
            "touch {}; cat >/dev/null",
            second.display()
        )));
        assert!(wait_until(|| second.exists()));
        assert_eq!(sidecar.status(), Status::Running);
        sidecar.stop();
    }

    #[cfg(unix)]
    #[test]
    fn a_served_profile_is_attached_to_and_taken_over_when_it_stops() {
        let (_dir, paths) = paths();
        let marker = paths.root().join("starts");
        let other = Arc::new(AtomicBool::new(true));
        let seen = Arc::clone(&other);
        let spec = script(&format!("echo x >> {}; cat >/dev/null", marker.display()));
        let sidecar = Sidecar::start(
            spec,
            sink(&paths),
            Box::new(|_| {}),
            Box::new(move || seen.load(Ordering::SeqCst)),
            Box::new(|| false),
        );
        let end = Instant::now() + Duration::from_secs(5);
        while sidecar.status() != Status::Attached && Instant::now() < end {
            std::thread::sleep(POLL);
        }
        assert_eq!(sidecar.status(), Status::Attached);
        assert!(!marker.exists());
        other.store(false, Ordering::SeqCst);
        let end = Instant::now() + Duration::from_secs(5);
        while !marker.exists() && Instant::now() < end {
            std::thread::sleep(POLL);
        }
        assert!(marker.exists());
        sidecar.stop();
        assert_eq!(sidecar.status(), Status::Stopped);
    }

    #[cfg(unix)]
    #[test]
    fn an_attached_profile_waits_for_its_service_and_takes_over_once_it_is_gone() {
        let (_dir, paths) = paths();
        let marker = paths.root().join("starts");
        let served = Arc::new(AtomicBool::new(true));
        let registered = Arc::new(AtomicBool::new(true));
        let (serving, expecting) = (Arc::clone(&served), Arc::clone(&registered));
        let sidecar = Sidecar::start(
            script(&format!("echo x >> {}; cat >/dev/null", marker.display())),
            sink(&paths),
            Box::new(|_| {}),
            Box::new(move || serving.load(Ordering::SeqCst)),
            Box::new(move || expecting.load(Ordering::SeqCst)),
        );
        assert!(wait_until(|| sidecar.status() == Status::Attached));
        served.store(false, Ordering::SeqCst);
        assert!(wait_until(|| sidecar.status() == Status::Starting));
        std::thread::sleep(Duration::from_millis(500));
        sidecar.restart(script(&format!(
            "echo x >> {}; cat >/dev/null",
            marker.display()
        )));
        std::thread::sleep(Duration::from_millis(500));
        assert!(!marker.exists());

        served.store(true, Ordering::SeqCst);
        assert!(wait_until(|| sidecar.status() == Status::Attached));
        assert!(!marker.exists());

        registered.store(false, Ordering::SeqCst);
        served.store(false, Ordering::SeqCst);
        assert!(wait_until(|| marker.exists()));
        sidecar.stop();
    }

    #[cfg(unix)]
    #[test]
    fn a_service_that_does_not_come_back_is_waited_for_only_so_long() {
        let shared = Shared {
            spec: Mutex::new(script("true")),
            sink: sink(&paths().1),
            log: Box::new(|_| {}),
            served: Box::new(|| false),
            expected: Box::new(|| true),
            stop: AtomicBool::new(false),
            reset: AtomicBool::new(false),
            status: Mutex::new(Status::Starting),
            unconfigured: Mutex::new(None),
        };
        assert!(!wait_for_service(&shared, Duration::from_millis(50)));
    }

    #[test]
    fn a_service_counts_only_when_its_file_names_this_profile() {
        let home = tempfile::tempdir().expect("home");
        let root = home.path().join("a & b");
        std::fs::create_dir_all(&root).expect("root");
        let paths = Paths::new(&root);
        let agents = home.path().join("Library/LaunchAgents");
        std::fs::create_dir_all(&agents).expect("agents");
        assert!(!service_registered(home.path(), &paths));

        let plist = agents.join("local.any-name.plist");
        let write = |profile: &str| {
            let text = format!("<string>--profile</string>\n<string>{profile}</string>");
            std::fs::write(&plist, text).expect("plist");
        };
        let escaped = root.display().to_string().replace('&', "&amp;");
        write(&format!("{escaped}2"));
        assert!(!service_registered(home.path(), &paths));
        write(&escaped);
        assert!(service_registered(home.path(), &paths));
    }

    #[cfg(unix)]
    #[test]
    fn a_service_registered_through_a_link_to_the_profile_counts() {
        let home = tempfile::tempdir().expect("home");
        let root = home.path().join("real");
        let link = home.path().join("link");
        std::fs::create_dir_all(&root).expect("root");
        std::os::unix::fs::symlink(&root, &link).expect("link");
        let agents = home.path().join("Library/LaunchAgents");
        std::fs::create_dir_all(&agents).expect("agents");
        let text = format!(
            "<string>--profile</string><string>{}</string>",
            link.display()
        );
        std::fs::write(agents.join("a.plist"), text).expect("plist");
        assert!(service_registered(home.path(), &Paths::new(&root)));
    }

    #[test]
    fn the_plist_the_dou_command_writes_is_the_one_read_here() {
        let golden = include_str!("../../../cli/src/service/launchd.test.ts");
        assert_eq!(
            served_by(golden),
            Some(PathBuf::from("/Users/a & b/.dou/dev"))
        );
    }
}

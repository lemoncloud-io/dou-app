//! The app starts as this computer's device guest, as the phone app does.
//!
//! When the engine holds no session — right after the shell attaches, and after a session ends — the
//! shell asks the engine to sign the device guest in (`dou/session/guest`). The DoU window waits on the
//! shell's local page meanwhile, so the web never makes a session of its own; once the engine holds the
//! guest's session, the window moves to the web. Only while the guest sign-in keeps failing does that
//! page offer "try again". An account comes later, from the Studio Agent tab's [Connect account].

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};

use crate::mcp_pipe;
use crate::profile::Paths;

pub const STATUS: &str = "dou/status";
pub const GUEST: &str = "dou/session/guest";

const RETRY_AFTER: &[Duration] = &[
    Duration::from_secs(2),
    Duration::from_secs(4),
    Duration::from_secs(8),
    Duration::from_secs(15),
];
const NAP: Duration = Duration::from_millis(250);

/// What the shell does next, read from the engine's `dou/status`.
#[derive(Debug, PartialEq, Eq)]
pub enum Next {
    /// The engine holds a session: nothing to do.
    Nothing,
    /// The engine is up and holds no session: sign the device guest in.
    SignInGuest,
    /// The engine did not answer: ask again after a wait.
    AskAgain(String),
}

pub fn next_step(status: &Result<Value, String>) -> Next {
    match status {
        Ok(status) if status["signedIn"] == false => Next::SignInGuest,
        Ok(_) => Next::Nothing,
        Err(error) => Next::AskAgain(error.clone()),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Phase {
    Idle,
    Trying,
    Failed(String),
    /// The engine cannot sign a guest in at all; asking again will not help.
    GaveUp(String),
}

/// An engine too old to know `dou/session/guest` will not learn it by being asked again.
pub fn gives_up(error: &str) -> bool {
    error.starts_with("unknown method")
}

pub struct GuestStart {
    phase: Mutex<Phase>,
    running: AtomicBool,
    now: AtomicBool,
}

impl Default for GuestStart {
    fn default() -> Self {
        Self::new()
    }
}

impl GuestStart {
    pub fn new() -> Self {
        Self {
            phase: Mutex::new(Phase::Idle),
            running: AtomicBool::new(false),
            now: AtomicBool::new(false),
        }
    }

    pub fn phase(&self) -> Phase {
        self.phase.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn set(&self, phase: Phase) {
        *self.phase.lock().unwrap_or_else(|e| e.into_inner()) = phase;
    }

    /// Asks the engine until it holds a session: once if it already does, again after each failure.
    /// `ask` stands for one engine request, so the loop is tested without an engine.
    pub fn run(&self, ask: impl Fn(&str) -> Result<Value, String>, sleep: impl Fn(Duration)) {
        let mut failures = 0usize;
        self.now.store(false, Ordering::SeqCst);
        loop {
            match next_step(&ask(STATUS)) {
                Next::Nothing => {
                    self.set(Phase::Idle);
                    return;
                }
                Next::AskAgain(error) => self.set(Phase::Failed(error)),
                Next::SignInGuest => {
                    self.set(Phase::Trying);
                    match ask(GUEST) {
                        Ok(_) => {
                            self.set(Phase::Idle);
                            return;
                        }
                        Err(error) if gives_up(&error) => {
                            self.set(Phase::GaveUp(error));
                            return;
                        }
                        Err(error) => self.set(Phase::Failed(error)),
                    }
                }
            }
            let wait = RETRY_AFTER[failures.min(RETRY_AFTER.len() - 1)];
            failures += 1;
            let mut waited = Duration::ZERO;
            while waited < wait && !self.now.swap(false, Ordering::SeqCst) {
                sleep(NAP);
                waited += NAP;
            }
        }
    }

    /// Starts the loop unless one runs; a running loop asks again at once.
    pub fn ensure(self: &Arc<Self>, paths: &Paths) {
        if self.running.swap(true, Ordering::SeqCst) {
            self.now.store(true, Ordering::SeqCst);
            return;
        }
        let me = Arc::clone(self);
        let paths = paths.clone();
        std::thread::spawn(move || {
            loop {
                me.run(
                    |method| mcp_pipe::request(&paths, method, json!({})),
                    std::thread::sleep,
                );
                me.running.store(false, Ordering::SeqCst);
                // A request that came in while the loop was finishing would otherwise be lost.
                if !me.now.swap(false, Ordering::SeqCst) || me.running.swap(true, Ordering::SeqCst)
                {
                    break;
                }
            }
        });
    }
}

/// Signs the device guest in when the engine holds no session.
pub fn ensure(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let (Some(guest), Some(page)) = (
        app.try_state::<Arc<GuestStart>>(),
        app.try_state::<crate::start_page::StartPage>(),
    ) {
        guest.ensure(&page.paths);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn only_an_engine_without_a_session_signs_a_guest_in() {
        assert_eq!(
            next_step(&Ok(json!({ "signedIn": false }))),
            Next::SignInGuest
        );
        assert_eq!(next_step(&Ok(json!({ "signedIn": true }))), Next::Nothing);
        assert_eq!(
            next_step(&Err("no socket".into())),
            Next::AskAgain("no socket".into())
        );
        assert_eq!(next_step(&Ok(json!({}))), Next::Nothing);
    }

    fn engine(
        replies: Vec<(&'static str, Result<Value, String>)>,
    ) -> impl Fn(&str) -> Result<Value, String> {
        let replies = RefCell::new(replies.into_iter());
        move |method| {
            let (expected, reply) = replies.borrow_mut().next().expect("an expected call");
            assert_eq!(method, expected);
            reply
        }
    }

    #[test]
    fn no_session_means_one_guest_sign_in() {
        let start = GuestStart::new();
        start.run(
            engine(vec![
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Ok(json!({ "userId": "g1", "guest": true }))),
            ]),
            |_| {},
        );
        assert_eq!(start.phase(), Phase::Idle);
    }

    #[test]
    fn a_held_session_is_left_alone() {
        let start = GuestStart::new();
        start.run(
            engine(vec![(STATUS, Ok(json!({ "signedIn": true })))]),
            |_| {},
        );
        assert_eq!(start.phase(), Phase::Idle);
    }

    #[test]
    fn a_failed_guest_sign_in_is_tried_again_until_it_works() {
        let start = GuestStart::new();
        let slept = RefCell::new(Duration::ZERO);
        start.run(
            engine(vec![
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Err("guest_failed: offline".into())),
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Ok(json!({ "guest": true }))),
            ]),
            |nap| *slept.borrow_mut() += nap,
        );
        assert_eq!(start.phase(), Phase::Idle);
        assert_eq!(*slept.borrow(), RETRY_AFTER[0]);
    }

    #[test]
    fn a_session_that_arrives_while_waiting_ends_the_retries() {
        let start = GuestStart::new();
        start.run(
            engine(vec![
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Err("guest_failed: offline".into())),
                (STATUS, Ok(json!({ "signedIn": true }))),
            ]),
            |_| {},
        );
        assert_eq!(start.phase(), Phase::Idle);
    }

    #[test]
    fn an_engine_without_the_method_is_not_asked_again() {
        let start = GuestStart::new();
        start.run(
            engine(vec![
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Err("unknown method dou/session/guest".into())),
            ]),
            |_| {},
        );
        assert_eq!(
            start.phase(),
            Phase::GaveUp("unknown method dou/session/guest".into())
        );
    }

    #[test]
    fn an_engine_that_does_not_answer_is_asked_again() {
        let start = GuestStart::new();
        start.run(
            engine(vec![
                (STATUS, Err("timed out".into())),
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Ok(json!({ "guest": true }))),
            ]),
            |_| {},
        );
        assert_eq!(start.phase(), Phase::Idle);
    }

    #[test]
    fn try_again_cuts_the_wait_short() {
        let start = GuestStart::new();
        let naps = RefCell::new(0);
        start.run(
            engine(vec![
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Err("guest_failed".into())),
                (STATUS, Ok(json!({ "signedIn": false }))),
                (GUEST, Ok(json!({}))),
            ]),
            |_| {
                *naps.borrow_mut() += 1;
                start.now.store(true, Ordering::SeqCst);
            },
        );
        assert_eq!(*naps.borrow(), 1);
    }
}

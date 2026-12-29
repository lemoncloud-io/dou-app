use serde::Serialize;
use serde_json::{Map, Value};

use super::skin::Skin;
use super::state::{CheckoutMode, State};
use super::theme;

pub const STORAGE_KEY: &str = "dou.studio.shell";

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mirror {
    pub launch: String,
    pub rev: u64,
    pub offline: bool,
    pub latency_ms: u32,
    pub css: String,
    pub skin: Option<Skin>,
    pub safe: [u32; 2],
    pub checkout: Vec<&'static str>,
    pub bag: Map<String, Value>,
}

pub fn checkout_list(mode: CheckoutMode) -> Vec<&'static str> {
    match mode {
        CheckoutMode::None => Vec::new(),
        CheckoutMode::Web => vec!["web"],
    }
}

pub fn mirror(state: &State, launch: &str, rev: u64, bag: Map<String, Value>) -> Mirror {
    Mirror {
        safe: [0, 0],
        launch: launch.to_string(),
        rev,
        offline: state.net.offline,
        latency_ms: state.net.latency_ms,
        css: theme::css(&theme::effective(&state.theme)),
        skin: state.theme.skins.get(&state.theme.skin).cloned(),
        checkout: checkout_list(state.checkout.mode),
        bag,
    }
}

fn literal(mirror: &Mirror) -> String {
    serde_json::to_string(mirror).unwrap_or_else(|_| "null".to_string())
}

const RUNTIME: &str = r#"if (!window.__douStudio) {
const S = { offline: false, latencyMs: 0, sockets: new Set() };
const KEY = __KEY__;
const SANDBOX = __SANDBOX__;
const pass = u => { try { const url = new URL(String(u), location.href); if (!/^(https?|wss?):$/.test(url.protocol)) return true; return url.hostname === 'ipc.localhost' || url.hostname === 'tauri.localhost'; } catch (e) { return true; } };
const later = () => S.latencyMs > 0 ? new Promise(r => setTimeout(r, S.latencyMs)) : Promise.resolve();
const refused = () => Promise.reject(new TypeError('Failed to fetch'));
const F = window.fetch;
if (F) window.fetch = function (input, init) { const u = typeof Request !== 'undefined' && input instanceof Request ? input.url : String(input); if (pass(u)) return F.call(window, input, init); if (S.offline) return refused(); return later().then(() => S.offline ? refused() : F.call(window, input, init)); };
const X = window.XMLHttpRequest;
if (X) { const open = X.prototype.open; const send = X.prototype.send; const abort = X.prototype.abort;
const fake = (xhr, k, v) => Object.defineProperty(xhr, k, { value: v, configurable: true });
const done = (xhr, types) => { fake(xhr, 'readyState', 4); fake(xhr, 'status', 0); for (const type of types) xhr.dispatchEvent(type === 'readystatechange' ? new Event(type) : new ProgressEvent(type)); };
X.prototype.open = function (m, u) { if (this.__douTimer) { clearTimeout(this.__douTimer); this.__douTimer = null; } delete this.readyState; delete this.status; this.__douUrl = String(u); return open.apply(this, arguments); };
X.prototype.abort = function () { if (this.__douTimer) { clearTimeout(this.__douTimer); this.__douTimer = null; done(this, ['readystatechange', 'abort', 'loadend']); return; } return abort.apply(this, arguments); };
X.prototype.send = function () { const xhr = this; const args = arguments; if (pass(xhr.__douUrl)) return send.apply(xhr, args);
const fail = () => { xhr.__douTimer = setTimeout(() => { xhr.__douTimer = null; done(xhr, ['readystatechange', 'error', 'loadend']); }, 0); };
if (S.offline) return fail(); if (S.latencyMs <= 0) return send.apply(xhr, args);
xhr.__douTimer = setTimeout(() => { xhr.__douTimer = null; if (S.offline) fail(); else send.apply(xhr, args); }, S.latencyMs); }; }
const W = window.WebSocket;
if (W) { const fire = (t, e) => { EventTarget.prototype.dispatchEvent.call(t, e); const h = t['on' + e.type]; if (typeof h === 'function') { try { h.call(t, e); } catch (x) {} } };
const dead = u => { const t = new EventTarget(); Object.setPrototypeOf(t, W.prototype);
const own = { url: u, readyState: 3, protocol: '', extensions: '', bufferedAmount: 0, binaryType: 'blob', onopen: null, onmessage: null, onerror: null, onclose: null };
for (const k of Object.keys(own)) Object.defineProperty(t, k, { value: own[k], writable: true, configurable: true });
t.send = () => { throw new DOMException('WebSocket is already in CLOSING or CLOSED state.', 'InvalidStateError'); }; t.close = () => {};
setTimeout(() => { fire(t, new Event('error')); fire(t, new CloseEvent('close', { code: 1006, wasClean: false })); }, 0); return t; };
const Wrapped = function (url, protocols) { const u = String(url); if (pass(u)) return protocols === undefined ? new W(url) : new W(url, protocols);
if (S.offline) return dead(u);
const ws = protocols === undefined ? new W(url) : new W(url, protocols);
const quiet = e => { if (ws.__douDropped && e.isTrusted) e.stopImmediatePropagation(); };
ws.addEventListener('message', quiet); ws.addEventListener('close', quiet); ws.addEventListener('error', quiet);
ws.addEventListener('close', () => S.sockets.delete(ws)); S.sockets.add(ws);
const send = ws.send.bind(ws); ws.send = d => { if (S.latencyMs > 0) setTimeout(() => { try { send(d); } catch (x) {} }, S.latencyMs); else send(d); };
return ws; };
Wrapped.prototype = W.prototype; Object.setPrototypeOf(Wrapped, W); window.WebSocket = Wrapped;
S.drop = () => { for (const ws of Array.from(S.sockets)) { ws.__douDropped = true; S.sockets.delete(ws); try { ws.close(); } catch (x) {} ws.dispatchEvent(new Event('error')); ws.dispatchEvent(new CloseEvent('close', { code: 1006, wasClean: false })); } }; }
const online = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
if (online && online.get) Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get() { return !S.offline && online.get.call(this); } });
const paint = css => { const old = document.getElementById('dou-studio-theme'); if (!css) { if (old) old.remove(); return true; } const root = document.head || document.documentElement; if (!root) return false;
const el = old || document.createElement('style'); el.id = 'dou-studio-theme'; if (el.textContent !== css) el.textContent = css; if (el.parentNode !== root || el !== root.lastElementChild) root.appendChild(el); return true; };
const apply = m => { if (!m || typeof m !== 'object') return; const was = S.offline; S.offline = !!m.offline; S.latencyMs = Math.max(0, Number(m.latencyMs) || 0);
if (S.offline && !was) { if (S.drop) S.drop(); window.dispatchEvent(new Event('offline')); } else if (!S.offline && was) window.dispatchEvent(new Event('online'));
const R = document.documentElement; if (R && Array.isArray(m.safe)) { ['--safe-top', '--safe-bottom'].forEach((k, i) => { const v = Number(m.safe[i]) || 0; if (v > 0) R.style.setProperty(k, v + 'px'); else R.style.removeProperty(k); }); }
S.css = typeof m.css === 'string' ? m.css : ''; paint(S.css); if (document.readyState === 'loading' && !S.waiting) { S.waiting = true; document.addEventListener('DOMContentLoaded', () => paint(S.css), { once: true }); }
const skin = m.skin && typeof m.skin === 'object' ? m.skin : null; const skinText = JSON.stringify(skin); if (S.skinText !== skinText) { S.skinText = skinText; window.CHATIC_APP_SKIN = skin; window.dispatchEvent(new Event('dou:skin')); }
if (Array.isArray(m.checkout) && window.CHATIC_APP_CAPABILITIES) window.CHATIC_APP_CAPABILITIES = Object.assign({}, window.CHATIC_APP_CAPABILITIES, { checkout: m.checkout.slice() });
if (m.bag && typeof m.bag === 'object') { const bag = Object.assign({}, m.bag); if (!SANDBOX) delete bag['checkout.sandbox']; window.CHATIC_APP_CONFIG_BAG = bag; }
try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (x) {} };
Object.defineProperty(window, '__douStudio', { value: Object.freeze({ apply }) });
}"#;

pub fn runtime(sandbox_allowed: bool) -> String {
    RUNTIME
        .replace(
            "__KEY__",
            &Value::String(STORAGE_KEY.to_string()).to_string(),
        )
        .replace(
            "__SANDBOX__",
            if sandbox_allowed { "true" } else { "false" },
        )
}

pub fn bootstrap(mirror: &Mirror, sandbox_allowed: bool) -> String {
    let key = Value::String(STORAGE_KEY.to_string());
    format!(
        "try {{ {runtime}\n{{ let m = {embedded}; try {{ const s = JSON.parse(localStorage.getItem({key}) || 'null'); if (s && typeof s === 'object' && s.launch === m.launch && Number(s.rev) > m.rev) m = s; }} catch (x) {{}} window.__douStudio.apply(m); }} }} catch (x) {{}}",
        runtime = runtime(sandbox_allowed),
        embedded = literal(mirror),
    )
}

pub fn live(mirror: &Mirror) -> String {
    format!(
        "window.__douStudio && window.__douStudio.apply({});",
        literal(mirror)
    )
}

pub fn live_then_reload(mirror: &Mirror) -> String {
    format!("{} location.reload();", live(mirror))
}

pub fn store_only(mirror: &Mirror) -> String {
    format!(
        "try {{ localStorage.setItem({}, {}); }} catch (x) {{}}",
        Value::String(STORAGE_KEY.to_string()),
        Value::String(literal(mirror))
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::studio::state::{Ctx, Origin, set};
    use serde_json::json;

    fn changed(state: &State, key: &str, value: Value) -> State {
        set(
            state,
            key,
            &value,
            Origin::Person,
            Ctx {
                sandbox_allowed: true,
            },
        )
        .expect("set")
        .0
    }

    #[test]
    fn the_mirror_follows_the_state() {
        let state = State::default();
        let off = mirror(&state, "l1", 4, Map::new());
        assert!(!off.offline);
        assert_eq!(off.latency_ms, 0);
        assert_eq!(off.css, "");
        assert!(off.checkout.is_empty());
        let state = changed(&state, "net.offline", json!(true));
        let state = changed(&state, "net.latencyMs", json!(1500));
        let state = changed(&state, "theme.token.--primary", json!("330 80% 60%"));
        let state = changed(&state, "checkout.mode", json!("web"));
        let on = mirror(&state, "l1", 4, Map::new());
        assert!(on.offline);
        assert_eq!(on.latency_ms, 1500);
        assert_eq!(on.css, ":root:root{--primary:330 80% 60%;}");
        assert_eq!(on.checkout, ["web"]);
        assert_eq!(on.rev, 4);
        let script = live(&on);
        assert!(script.contains("\"offline\":true"));
        assert!(script.contains("\"latencyMs\":1500"));
        assert!(script.contains("\"checkout\":[\"web\"]"));
        let back = live(&mirror(
            &changed(&state, "net.offline", json!(false)),
            "l1",
            5,
            Map::new(),
        ));
        assert!(back.contains("\"offline\":false"));
    }

    #[test]
    fn the_mirror_carries_the_chosen_skin_only() {
        let state = changed(
            &State::default(),
            "theme.skin.import",
            json!({
                "format": "dou-skin", "version": 1, "name": "blackbean",
                "dark": { "background": "265 18% 9%" }
            }),
        );
        let on = mirror(&state, "l1", 1, Map::new());
        assert_eq!(on.skin.as_ref().map(|s| s.name.as_str()), Some("blackbean"));
        assert_eq!(on.css, "");
        assert!(live(&on).contains("\"background\":\"265 18% 9%\""));
        let off = changed(&state, "theme.skin", json!("none"));
        assert_eq!(mirror(&off, "l1", 2, Map::new()).skin, None);
    }

    #[test]
    fn the_runtime_wraps_every_request_path_and_lets_the_shell_through() {
        let script = runtime(false);
        for needle in [
            "window.fetch = function",
            "X.prototype.send = function",
            "X.prototype.abort = function",
            "'readyState', 4",
            "window.WebSocket = Wrapped",
            "new TypeError('Failed to fetch')",
            "code: 1006",
            "new Event('offline')",
            "new Event('online')",
            "'onLine'",
            "ipc.localhost",
            "dou-studio-theme",
            "CHATIC_APP_SKIN",
            "new Event('dou:skin')",
            "CHATIC_APP_CAPABILITIES",
            "CHATIC_APP_CONFIG_BAG",
            "--safe-top",
            "\"dou.studio.shell\"",
            "const SANDBOX = false;",
        ] {
            assert!(script.contains(needle), "{needle}");
        }
        assert!(runtime(true).contains("const SANDBOX = true;"));
        assert!(!script.contains("__KEY__"));
        assert!(!script.contains('\\'));
    }

    #[test]
    fn the_bootstrap_prefers_a_newer_stored_mirror() {
        let script = bootstrap(&mirror(&State::default(), "l1", 0, Map::new()), false);
        assert!(script.contains("s.launch === m.launch && Number(s.rev) > m.rev"));
        assert!(script.contains("window.__douStudio.apply(m)"));
        assert!(!script.contains("\\n"));
    }

    #[test]
    fn a_hostile_bag_value_stays_inside_its_string() {
        let mut bag = Map::new();
        bag.insert("ui.theme".into(), json!("\"x\"}); alert(1); ({\""));
        let script = live(&mirror(&State::default(), "l1", 1, bag));
        assert!(script.contains("alert(1)"));
        let parsed: Value = serde_json::from_str(
            script
                .trim_start_matches("window.__douStudio && window.__douStudio.apply(")
                .trim_end_matches(");"),
        )
        .expect("one JSON literal");
        assert_eq!(parsed["bag"]["ui.theme"], "\"x\"}); alert(1); ({\"");
        let stored = store_only(&mirror(&State::default(), "l1", 0, Map::new()));
        assert!(stored.starts_with("try { localStorage.setItem(\"dou.studio.shell\", \"{"));
    }

    #[test]
    fn a_reload_follows_the_apply() {
        let script = live_then_reload(&mirror(&State::default(), "l1", 0, Map::new()));
        assert!(script.ends_with("location.reload();"));
    }
}

# ADR-0400: The Tauri app is one desktop app whose engine holds the one session

> Status: Accepted · Decided: 2026-12-04 · Amended by [ADR-0403](./0403-the-tauri-app-is-one-window-with-a-studio-panel.md): decision 1 (one window, the DoU webview beside a Studio panel whose Agent tab replaces the Agent window) and decision 8 (the DoU webview starts as the device guest and shows no sign-in; an account is connected from the Agent tab); [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md): decision 1 (a development tool whose one process and window host several profiles) · Builds on: [ADR-0387](./0387-desktop-v2-runs-the-ts-runtime-in-node-and-rust-is-the-shell.md), [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md), [ADR-0309](./0309-the-phone-shell-may-own-the-session-settled-per-launch.md), [ADR-0363](./0363-a-page-asks-a-shell-whose-runtime-already-holds-the-session.md) · Amends: [ADR-0384](./0384-the-tauri-shell-loads-the-deployed-web-and-answers-the-bridge-from-rust.md) (the bridge check), [ADR-0390](./0390-cli-profiles-are-per-stage-and-separate-from-the-app.md) decision 4 (the app and the cli share a profile) · Scope: `apps/desktop-tauri/`, `apps/cli/`

## Context

The Tauri app (ADR-0384, ADR-0387) had two windows that did not agree with the rest of DoU.

- The Agent window did sign-in, permissions and the Claude registration in Rust of its own while the `dou` command came to do the same work (ADR-0391, ADR-0398). The two drifted: the app read the `*` (every room) that `dou rooms` writes as an unknown room and allowed none.
- The Agent window (the engine) and the DoU window (the page) signed in separately. One person showed as two devices, and signing out of one left the other signed in.
- The DoU window answered 16 bridge requests. The phone shell answers about 120. Without attachments, file transfers, voice recording and logs in the handshake the web never turned those features on.
- The app kept its profile in its application data folder, so the app and `dou` on one machine ran two engines with two sign-ins.

## Decision

1. **One desktop app, separate from Electron.** The Tauri app does not replace the Electron desktop app; the two install side by side. It has a menu bar (tray) icon, one Agent window and one DoU window. The DoU window shows the deployed `apps/web` at phone proportions, so a web release reaches it without an app release.
2. **The engine holds the one session.** The DoU window does not sign in by itself. The shell offers `CHATIC_APP_RUNTIME` (with `held: true` once the engine is signed in), and the page asks over the runtime bridge contract of ADR-0309 and ADR-0363, with the engine (`apps/cli`) in the place the phone app takes. The shell forwards `RuntimeHello`, `RuntimeCall`, `RuntimeSubscribe` and `RuntimeUnsubscribe` to the engine's `dou/runtime` socket method and pushes the engine's runtime events back; it reads none of them. `FetchSessionOwner` answers that the engine owns the session, and the page may not move it. Signing out happens in the engine, and both windows follow.
3. **One engine per computer: attach or start.** The app and `dou` share the stage's profile (`~/.dou/prod` or `~/.dou/dev`; `--profile` still names any folder). At start the app tries the profile's `mcp.sock`: when an engine answers, the app attaches to it; otherwise it starts its own. Quitting the app stops only an engine it started. A profile signed in under the old application data folder is not moved.
4. **The Agent window calls the engine.** Connection state, pairing, permissions, the Claude registration and the activity list are `dou/*` methods on `mcp.sock`, served by the same functions the `dou` commands run. The shell keeps no copy of these rules and no Rust re-implementation of sign-in, permissions or registration.
5. **Only a person widens access, behind an OS dialog.** The Agent window asks the engine for a dry run first; when the change widens access, the shell shows an OS dialog with the old and the new access and sends the change only after Allow. Narrowing needs no dialog. ADR-0391 decision 3 holds unchanged for the app.
6. **The DoU window decides every phone-shell request.** For each request the phone shell answers, the desktop answers it the way the phone does, answers it the desktop way, or leaves it unanswered, and the handshake lists only answered requests. Phone-only features (in-app purchase, the photo library, haptics, SMS, contacts, app icons, share intake) and the phone's native cache (the web uses IndexedDB under this shell) stay unanswered. A script reads the phone shell's handler lists and fails when a request has no decision.
7. **The engine ships inside the app.** Installing the app is enough to sign in; no separate `dou` install is needed. An engine started from the command line is used instead when it already serves the profile (decision 3).
8. **The DoU window shows a sign-in screen too.** Before the engine is signed in, the DoU window shows the same sign-in (a code and a QR code) as the Agent window, as a local page of the shell; the web is not changed for it. Signing in from either window signs in the one engine, so both windows are signed in.
9. **Releases go to the repository's GitHub Releases.** Prod and dev are released separately; dev is a pre-release. The macOS build is signed with a Developer ID and notarised; the Windows build starts unsigned (one SmartScreen warning). Updates use the Tauri updater with its own signing key, one update list per channel on the releases.

## Alternatives

- **Replace the Electron desktop app.** Electron still serves people this app does not; keeping them apart lets this app grow without carrying Electron's surface.
- **Two sign-ins, one per window.** Simple, but one person is two devices and a sign-out is half done.
- **The page owns the session and the engine asks the page.** The engine must run with no window open, for agents and pushes; the window cannot be the owner.
- **Keep the app's own profile (ADR-0390 decision 4).** Two engines on one machine, two sign-ins and two devices for one person.
- **Keep the Agent window in Rust.** Every rule would be written twice and drift again, as the `*` room list did.
- **Answer every request the phone shell answers.** Several are phone hardware or store features with no desktop meaning; answering them falsely would turn on web features that then fail.
- **Require an installed `dou` beside the app.** One more install step before a person can sign in.
- **Show the web's own sign-in in the DoU window.** The page would sign in by itself again, the second sign-in decision 2 removes.

## Consequences

- A person who used an earlier build signs in once more on the shared profile.
- An attached engine older than the app lacks the newer methods (`dou/runtime`); the app reports that `dou` needs an update instead of failing silently.
- The phone shell is now a reference for this app: a request added to the phone shell fails the desktop contract check until it gets a desktop decision.
- Signing and notarising need the company's Apple certificate in the repository secrets before the first public release; until then the installer CI stays on hold.

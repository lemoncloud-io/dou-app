# ADR-0405: One Tauri shell hosts several profiles, each a set of views with its own engine

> Status: Accepted · Decided: 2026-12-08 · Amended by: [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md) decision 5, [ADR-0427](./0427-a-studio-profile-carries-its-own-stage-and-changes-its-web-source-in-place.md) (a profile's own stage, source changed in place) · Amends: [ADR-0400](./0400-the-tauri-app-is-one-desktop-app-whose-engine-holds-the-one-session.md) decision 1 (what the app is for) and its one-profile-per-app model · Builds on: [ADR-0403](./0403-the-tauri-app-is-one-window-with-a-studio-panel.md), [ADR-0404](./0404-studio-controls-go-through-one-shell-state.md), [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md), [ADR-0390](./0390-cli-profiles-are-per-stage-and-separate-from-the-app.md) · Scope: `apps/desktop-tauri/`

## Context

ADR-0400 described the Tauri app as a desktop app for people; ADR-0403 and ADR-0404 gave it one window with a Studio panel that changes the environment the web runs in. In use it has become a development tool, like the virtual shell: a place to run the deployed web on the real shell contract and check it, most often with several accounts at once (sending messages back and forth, permissions, invites).

- Each profile runs in its own process today. The `DoU ▾` menu starts this executable again with `--profile <dir>`, so every account is a separate window with its own Studio, tray icon and logs, and switching accounts means finding another window.
- A social sign-in's return link (`dou-tauri://oauth`) reaches only one running instance, so it has to be forwarded between processes to the profile that started the sign-in.
- The shell's state is process-wide: one engine handle, one pending sign-in, one main webview, one Studio state.
- The mini-app dev tools (`libs/mini-app/devtools`) come next: several views (a profile's web and the mini apps it opens) shown and operated inside one Studio.

## Decision

1. **The app is a development tool.** It is for building and checking the web and mini apps against the real shell, with several accounts. This replaces the purpose ADR-0400 decision 1 gave it; the rest of that decision (separate from Electron, the deployed web, the tray) holds.
2. **One shell process and one window host a registry of profiles.** The process keeps a registry from profile id to the profile's engine handle, pending sign-in, Studio state and views. The window and its Studio show one profile at a time and switch between open profiles at once. Choosing a profile from the `DoU ▾` menu opens it in this process instead of starting another. _(Amended 2026-12-11 by [ADR-0416](./0416-one-mcp-hub-reaches-every-profile-and-studio-shows-them-side-by-side.md): up to four profiles are shown side by side.)_
3. **A profile is a set of views.** Each profile holds its main webview (the deployed web, with the profile's own storage) and, later, mini-app views. A view is addressed by profile id and view id; bridge requests, logs, network conditions, Studio controls and the MCP `studio_*` tools pick their target by that address. The bridge routes a request by the webview it came from to that profile's engine.
4. **Each profile keeps its own `dou serve` engine.** One engine holds one session, as in ADR-0400 decisions 2 and 3; an engine never serves two profiles.
5. **Hidden views stay alive.** A profile that is not shown keeps its webviews loaded and its engine running, so switching is immediate and each profile stays in sync. _(Amended 2026-12-15 by [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md): a profile closed from its tab or by an agent leaves the window, its engine stops and it stays stopped until it is opened again.)_
6. **Profile folders and `shell.lock` are unchanged.** Profiles are the same folders as today (`~/.dou/prod`, `prod-2`, …, or any `--profile` folder), so `dou --profile` and `dou-shellctl --profile` work as before. The process takes `shell.lock` for every profile it hosts; another start that names a hosted profile hands over to this process, as it does now.
7. **Claude MCP is registered per profile.** The default profile keeps the `dou` registration. Every other profile is registered as `dou-<folder>` (`dou-prod-2`), named after its folder so a rename does not re-register it, with the display name in the description. _(Amended 2026-12-08: Claude's MCP server config has no description field, so the display name is not written anywhere; the rule is in [`apps/cli/docs/mcp`](../../apps/cli/docs/mcp/README.md#claude-registration-names).)_ Each registration reaches only that profile's `mcp.sock`, and its room access is its own; only a person widens it (ADR-0391 decision 3). _(Amended 2026-12-11 by [ADR-0416](./0416-one-mcp-hub-reaches-every-profile-and-studio-shows-them-side-by-side.md): the stage default registration is the MCP hub, which reaches every profile.)_
8. **Hidden profiles send no OS notifications.** Studio's profile list shows each hidden profile's unread count instead.
9. **"Open in a new window" stays.** A profile can still open in a window of its own, to set two accounts side by side.
10. **No profiles reopen at login.** Open at Login starts the default profile only.
11. **macOS before 14 opens one profile at a time.** Webviews there share one WebKit store, so two profiles would share web storage. Choosing another profile replaces the open one.
12. **The release, the updater and Open at Login stay for now.** ADR-0400 decision 9 and the login item are kept unchanged until a separate decision trims them for a development tool.

## Alternatives

- **Keep one process per profile.** Switching is never immediate, every profile repeats the window, Studio, tray and logs, and sign-in links keep being forwarded between processes.
- **One window per profile in one process.** The registry is shared, but every profile still has its own Studio, and the mini-app views would have no single place to be operated from.
- **One engine serves every profile.** The runtime (`libs/runtime`) assumes one session per process; changing that is a large change, and one failure would reach every profile.
- **Unload hidden views.** Saves memory but reloads on every switch and loses each profile's screen state. An "unload after N minutes hidden" rule can be added later if memory becomes a problem.
- **A profile list file of the app's own.** The app and `dou` would see different profiles.
- **One `dou` MCP registration with a profile argument.** The access boundary between accounts blurs, and the meaning of existing connections changes.

## Consequences

- Shell memory stops growing by one shell per profile; each profile still costs its engine and one WebKit web process per view.
- Every place that assumes one profile per process (the engine handle, the pending sign-in, the main webview, the Studio state, `shell.sock`, the tray, the Claude registration, logs) moves into the registry. The webview label `main` becomes per profile.
- Sign-in links are routed inside the process to the profile that started the sign-in; forwarding between processes is removed.
- A person sees a list of Claude MCP servers, one per open profile, instead of one `dou`.
- Notifications from accounts not on screen appear only in Studio, which suits testing but not everyday use; the app is no longer meant for that.
- On macOS before 14 multi-account testing still needs separate windows used one at a time.

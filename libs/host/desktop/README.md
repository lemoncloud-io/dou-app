# @chatic/host-desktop

**The host capabilities an Electron main process carries out for the web inside it.** The desktop-web
half (`@chatic/host-web-desktop-shell`) asks over the bridge; this package does the work in main
([ADR-0375](../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).
Capabilities move here one at a time; it holds the link preview fetch, the download rules, launch at login, the permission rule, the app language and the updater.

Tags: `layer:adapter` · `platform:desktop` · `formfactor:any`.

```ts
import { fetchUrlMetadata } from '@chatic/host-desktop';

host.registerHandler('FetchUrlMetadata', async message => ({
    type: 'OnFetchUrlMetadata',
    success: true,
    data: await fetchUrlMetadata(message.data.url),
}));
```

The bridge handlers, the IPC and the window stay in the app (`apps/desktop/src/main/bridgeHandlers.ts`), except the
updater, which registers its two requests on the host passed to `startUpdater` (see [Updates](#updates)); see
[`apps/desktop/README.md`](../../../apps/desktop/README.md).

| Export                                                                  | Does                                                                                                                                                 |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fetchUrlMetadata(url)`                                                 | the page's title, description, https image and site name; `{ success: false, url }` when it cannot                                                   |
| `isPrivateHost(host)`                                                   | `true` for a host name the preview fetch refuses (loopback, private, link-local, single-label, `.local`)                                             |
| `UrlMetadataResult`                                                     | the result shape, the `OnFetchUrlMetadata` payload                                                                                                   |
| `savesWithoutAsking(name, mimeType)`                                    | `true` for an image whose name has its type's extension, which saves with no dialog                                                                  |
| `createDownloadTargets(dir, exists)`                                    | picks a free name in `dir` (`image (1).png`), counting names still in flight as taken                                                                |
| `createDownloadLog(limit?)`                                             | the last finished paths under opaque ids, so the page can ask to reveal only what the shell saved                                                    |
| `DOWNLOAD_DONE_CHANNEL` · `DOWNLOAD_REVEAL_CHANNEL` · `DownloadDone`    | the download IPC contract, also at `@chatic/host-desktop/downloadsContract`                                                                          |
| `createLoginItem(host, platform)`                                       | reads and writes the OS login item through `host` (electron `app`); `read()` and `write(enabled)` return what the OS reports                         |
| `LOGIN_ITEM_UNSUPPORTED`                                                | `{ enabled: false, supported: false }`, the answer off macOS and Windows and to an untrusted frame                                                   |
| `LOGIN_ITEM_CHANNEL` · `LaunchAtLoginState`                             | the launch-at-login IPC contract, also at `@chatic/host-desktop/loginItemContract`                                                                   |
| `AGENT_CHANNEL` · `AgentRequest` · `AgentResult` and the `Agent*` types | the Claude connection IPC contract (engine state, connectors, settings, rooms, activity), also at `@chatic/host-desktop/agentContract`               |
| `grantsPermission(permission, url, isTrustedUrl)`                       | `true` for the permissions the page may have: notifications, sanitized clipboard writes, fullscreen to a trusted page                                |
| `bindPermissionRequests(session, isTrustedUrl)`                         | answers a session's permission requests with `grantsPermission`                                                                                      |
| `IsTrustedUrl` · `PermissionRequestSession`                             | the trust check and the part of electron `Session` it uses                                                                                           |
| `resolveAppLanguage(locale)`                                            | the bare language subtag of a locale (`ko-KR` → `ko`), `en` when there is none                                                                       |
| `startUpdater(host, beforeQuit)`                                        | in a packaged build, answers `StartUpdateDownload` / `RestartToUpdate` on `host` and pushes `OnUpdateStatus`; only at `@chatic/host-desktop/updater` |
| `UpdaterBridgeHost`                                                     | the part of the bridge host (`AppBridgeHost`) the updater uses, also at `@chatic/host-desktop/updater`                                               |

## Link previews

The fetch runs in main because the renderer is held by CORS, and anyone can make a message contain any URL, so
it is guarded against reaching the internal network:

- http(s) only; private, loopback and link-local hosts (IPv4, IPv6, mapped and compatible forms, single-label
  names, `.local`/`.internal`) are refused before every request;
- redirects are followed by hand (at most five), so each hop is checked first;
- a 3 s total timeout and a 256 KB read cap;
- only an https image URL is returned.

Not covered: a public name that resolves to a private address (DNS rebinding), since the check sees the name.
The tests are in `src/unfurl.test.ts`.

## Downloads

`apps/desktop/src/main/downloadsIpc.ts` listens to `will-download` and owns the IPC; the rules it applies are here:

- only a PNG, JPEG, GIF or WebP whose name has the matching extension skips the save dialog, so a script in
  the page cannot drop an executable into Downloads unseen;
- a name already on disk or still in flight gets a number, since `will-download` asks for a path before any
  byte is written;
- a completed download gets an id in the log (an interrupted one is reported without one, a cancelled one not
  at all), and `chatic-download:reveal` takes that id back; the log keeps the last 50 paths and never takes a
  path from the page.

The preload imports the contract from `@chatic/host-desktop/downloadsContract`: the preload runs sandboxed and
can require only `electron`, and the package root also carries the link preview fetch, which needs `node:net`.
The tests are in `src/downloads.test.ts`.

## Launch at login

`apps/desktop/src/main/loginItemIpc.ts` owns the `chatic-login-item` channel and passes electron's `app`; the rules are here:

- only macOS and Windows are supported; elsewhere every read and write answers `LOGIN_ITEM_UNSUPPORTED` and the
  OS is never touched;
- a write returns the setting read back from the OS, not the value asked for, since the OS can leave the
  registration pending approval;
- nothing is registered until the person turns it on, so a fresh install does not start at login.

The preload imports the contract from `@chatic/host-desktop/loginItemContract`, for the same sandbox reason as
downloads. The tests are in `src/loginItem.test.ts`.

## Permissions

`apps/desktop/src/main/index.ts` binds the rule to electron's default session and passes `isTrustedUrl`, since
which origins are trusted (the web URL, the custom UI bundle while it is on) is the app's state:

- the page is remote content, so anything the app does not use (camera, microphone, location, …) is denied
  rather than Electron's allow-all default;
- notifications and sanitized clipboard writes are always granted;
- fullscreen is granted only to a trusted page, so a video's fullscreen button works there and nowhere else.

The sub web view's sessions refuse every request on their own and do not use this rule. The tests are in
`src/permissions.test.ts`.

## App language

`apps/desktop/src/main/mainWindow.ts` passes `VITE_DESKTOP_LANGUAGE` or electron's `app.getLocale()` and injects the
result into the page:

- the language is the locale's bare subtag (`ja`, `zh`), lower-cased, from `-` or `_` forms alike, as the phone
  injects it;
- anything that is not two or three letters, or no locale at all, falls back to `en`.

The tests are in `src/appLanguage.test.ts`.

## Updates

`apps/desktop/src/main/mainWindow.ts` calls `startUpdater` with the window's bridge host and the quit guard; the
updater itself is here, on `electron-updater`'s feed from the app's `electron-builder` publish config:

- nothing runs in a development build (`app.isPackaged` false);
- checks run at launch, every 30 minutes, on wake and on window focus, at most once per 10 minutes, and never
  while an update is downloading or downloaded (`updateCadence.ts`);
- downloading waits for `StartUpdateDownload`; `RestartToUpdate` runs `beforeQuit` (the quit guard, and the
  engine stop when the shell runs one) and waits for it when it returns a promise, then installs with
  `quitAndInstall()`'s default arguments;
- only an error during a download the user started is pushed; a failed background check stays silent;
- the run, each check and the install are logged to `updater.log` in `app.getPath('logs')`, cut at launch past
  1 MiB, written synchronously and never allowed to fail the update (`updaterLog.ts`).

The updater is imported from `@chatic/host-desktop/updater`, not the package root, so importing the root
loads no `electron-updater` (whose `autoUpdater` builds the platform updater on first read).
`apps/desktop/src/main/updater.ts` re-exports `startUpdater` so `mainWindow.ts` keeps its import. The tests are in
`src/updater.test.ts`, `src/updateCadence.test.ts` and `src/updaterLog.test.ts`; the app's
`src/main/updater.test.ts` checks the pushed events against the bridge vocabulary.

## Claude connection

`AGENT_CHANNEL` (`chatic-agent`) carries one request at a time from the settings page's Claude page to the shell, which
answers from the dou engine's `mcp.sock`. `AgentRequest` names the action: `state`, `connectors`, `copyCommand`,
`connect` / `disconnect` (`claude-code`, `claude-desktop` or `codex`), `settings` / `saveSettings`, `rooms`, `activity` /
`deleteActivity`. Every answer is an `AgentResult`: `{ ok: true, value }` or `{ ok: false, code, message }`, the code
one of `untrusted`, `bad_request`, `unavailable` (no engine in this build, or it does not hold the session this run),
`not_running`, `update_needed`, `bad_params`, `register_failed`, `not_allowed` (the person declined the shell's
dialog, or the engine refused the rooms) or `error`. `message` is the shell's own wording, and the engine's text reaches the page only for `bad_params`;
the engine's other failure text, which can hold home-folder paths, stays in the shell's log. `state`
always answers: `absent`, `starting`, `serving` or `page` with the reason the page kept the session. The connectors
carry no paths: `copyCommand` puts the `claude mcp add` line on the clipboard in the shell. Three actions ask in a
shell dialog the page cannot word or skip: a `saveSettings` the engine previews as wider, a `connect` with
`replace: true`, and every `deleteActivity` (one id, or `all: true`). The handler is `apps/desktop/src/main/engine/agentIpc.ts`;
the preload imports the contract from `@chatic/host-desktop/agentContract` for the same sandbox reason as downloads.

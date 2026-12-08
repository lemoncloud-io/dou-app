# shell

The DoU window, the profile it runs in, where its web comes from, its logs, and the `shell.sock` control socket.

## Loading

The DoU webview (`main:<profile id>`, see [Profile registry](#profile-registry)) opens the web address directly (`WebviewUrl::External`); there is no local page in between on the happy path. The initialization script that injects the bridge is guarded by the web origin, so it does nothing on local pages.

Two things detect a web that cannot be reached, because the webview gives no load-error hook:

- **Probe.** When the window is created, a task opens a TCP connection to the web's host and port (3 s limit) in parallel with the load. If it fails and the page has not finished loading, the window moves to the offline page. A direct connection can be blocked where the webview's proxy still works; the offline page then reloads the web by itself, so the cost is a short flash.
- **Watchdog.** A navigation that starts on the web origin arms a 15 s timer; the page-load `Finished` event disarms it. A page that never finishes moves the window to the offline page. A new navigation re-arms it and supersedes the older timer.

While the dou engine holds no session, the window shows its own start page, `ui/start.html`, instead of the web: the shell signs this computer's device guest in and the window returns to the web once the engine holds the session. The page offers Try again only while that fails ([One sign-in](../bridge/README.md#one-sign-in)).

The offline page (`ui/offline.html`, `offline.js`) takes the web address in its `to` query. It shows "No connection", waits 1.5 s, then requests the address (no-cors, 8 s limit) and replaces itself with it once the request succeeds. While that fails it retries on a growing delay (1, 2, 4, 8, then every 15 seconds), at once on the browser's `online` event, and on the button. Only an `https` address (or `http://localhost`) is followed.

The default address is baked at build time: `DOU_WEB_URL` if set, else the dev web in a debug build and the production web in a release build; `--app` ([App source](#app-source)) replaces it. Nothing here depends on which web it is. The address in use, whatever its source, is the only origin the bridge capability allows.

A debug build prints `main page loaded N ms after launch` when the main page finishes loading.

The DoU webview turns off its native drag-and-drop handler, and so does the `studio` webview (`disable_drag_drop_handler`). Left on, the shell takes a file dropped on the window and the page never gets the browser `drop` event, so dropping a file into a chat room would do nothing. With it off, the web reads the dropped file as a browser `File` and holds it above the composer as an attachment; no path reaches the web.

### Measured (2026-11-27)

Debug build on macOS against `scripts/smoke/page.html` on `http://localhost:4173`, 5 cold starts each, time from process start to the request that serves the page:

|                                     | median | runs (ms)                  |
| ----------------------------------- | ------ | -------------------------- |
| before (local loader, then the web) | 954    | 2321, 902, 832, 954, 1036  |
| after (the web directly)            | 1006   | 2107, 1087, 911, 915, 1006 |

The runs overlap: on loopback the removed hop is cheap, and a first start after a rebuild is slower. What the change removes is the loader's own request to the web before the real load; the gap between the two requests in the old runs was 65 ms median (65, 95, 57, 26, 66 ms), and it grows by a round trip plus a TLS handshake on a real network. No faster start is claimed on loopback. The offline path was run by starting the app with nothing listening: the offline page showed, and once the server came up the page loaded by itself and the bridge handshake passed.

## Profile

`--profile <dir>` makes one folder one instance. Without it the shell uses `~/.dou/prod`, or `~/.dou/dev` when its stage is not `prod`: the folder the `dou` command uses by default. The app and the command then share one engine, one sign-in and one device ([Node sidecar](#node-sidecar)). Before this the default was the app data directory; a profile signed in there is not moved, so the first start after the change asks for sign-in once.

| Path                                    | What it is                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `app.json`                              | the app source and the localhost port of a served folder                                                            |
| `settings.json`                         | the access settings dou reads and writes ([agent](../agent/README.md#permissions))                                  |
| `app-language.json`                     | the Studio language choice                                                                                          |
| `studio.json`                           | the Studio state: screen, network, notifications, checkout, theme, agent table ([studio](./studio.md))              |
| `login-item.json`                       | whether Open at Login was decided ([Tray](#open-at-login))                                                          |
| `webview/`                              | WebView storage on Windows; macOS keys its store by the folder instead                                              |
| `node/`                                 | dou session files (`storage.file`)                                                                                  |
| `shell-data/`                           | what the DoU window's bridge keeps: preferences, logs, shell-owned files ([bridge](../bridge/README.md#shell-data)) |
| `logs/`                                 | `shell.log`, `webview.log`, rotated                                                                                 |
| `shell.lock`                            | the single-instance lock                                                                                            |
| `shell.sock`                            | the control socket (Windows: `shell.pipe` names the pipe)                                                           |
| `mcp.sock`                              | the dou MCP server (Windows: `mcp.pipe` names the pipe)                                                             |
| `dou.env`                               | optional `VITE_*` file passed to dou as `--env-file`                                                                |
| `device-id`, `vault.key`, `secrets.bin` | identity and the vault, per profile                                                                                 |

The folder is created with mode 0700; a folder that already holds a profile (or is empty) is tightened to 0700, any other existing folder is left as it is. The lock is an OS file lock on `shell.lock`, so a crash releases it and two profiles run side by side. A second start on a locked profile hands its deep-link arguments (`dou-tauri://` and `dou-tauri-dev://` only) to the running instance over `shell.sock` as `second_instance`, which shows its main window (opening a new one when it was closed), and exits. That is how the sign-in return reaches the running app on Windows.

Storage is isolated per profile when `--profile` is given: on macOS 14 and later through a WKWebView data store identified by a UUID derived from the profile path, on Windows through a WebView2 user data folder inside the profile. Earlier macOS versions share one store. The keychain entry of the vault key is per profile as well.

### Profile registry

The process keeps a registry of the profiles it hosts (`src-tauri/src/profile_host.rs`). Each entry holds the profile folder and what belongs to that profile alone: its `shell.lock`, logs, engine handle, push token slot, bridge and vault, shell data, waiting social sign-in, Studio state, start page and engine link, mini-app host and DoU webview. The registry holds one profile, opened at start, and that profile is the selected one. The window, the Studio panel's open state and layout, the tray, the app language and Open at Login belong to the process.

A profile's id is its folder name made safe for a webview label (letters, digits, `-` and `_`; anything else becomes `-`; the folder part cut to 40 characters), with `_2`, `_3`, … added when two hosted folders share a name. A view is addressed by profile id and view id: the DoU webview is `main:<id>` and a mini-app window `subview-<viewId>:<id>`. A bridge request, a start page command or a mini-app request finds its profile from the label of the webview that sent it. The Studio panel and what has no webview (the tray, the menus, the global shortcut, an OS notification without a profile) act on the selected profile. A `shell.log` line about one profile goes to that profile's log; a line about the process goes to the log of every hosted profile.

### Profiles from the menu

The app switcher (`DoU ▾` in the title bar) lists the profiles (`studio/profiles.rs`) under a header that names this window's profile (`This window: Profile 2`): the stage's default folder (`~/.dou/prod` or `~/.dou/dev`), its numbered siblings (`prod-2`, `prod-3`, …, folders only), and this window's profile when it lives elsewhere. This window's profile is checked; another profile whose shell answers on its `shell.sock` (on Windows, whose pipe named in `shell.pipe` opens or reports busy; the probe never touches another profile's `shell.lock`, so it cannot race a profile that is starting) is marked `running`.

A profile is called by its name, or by its default label (`Default profile`, `Profile N`, or the folder name). `Rename This Window's Profile…` turns the title bar's app name into a text field; Enter saves the name to `profile.json` in the profile folder (at most 40 characters, white space squeezed), an empty name removes the file and brings the label back, and Esc or clicking anywhere outside the field cancels. After a save the focus returns to the app switch. The title bar shows `DoU · <name>` and the window title `DoU — <name>` for every profile except the default one without a name, so the windows can be told apart in the Dock and Mission Control. Choosing another starts this executable again with `--profile <dir>`, or with no argument for the default folder so that profile keeps its own login item; when that profile already runs, the second start hands over and its window comes to the front. `Open a New Profile` creates the next free numbered folder and starts it as a new device guest. The list is read from the folders each time the menu opens, so a folder removed by hand disappears. A profile started from the menu runs in its own process group and without the restart variable, like a restart from `shell.sock` ([Open at Login](#open-at-login)), so quitting the profile that opened it leaves it running. This process-per-profile model is being replaced by one process and one window that host every open profile, each with its own engine and views ([ADR-0405](../../../../docs/adr/0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md)).

Limits that come with more than one profile at a time:

- On macOS before 14 every profile shares one WebKit store (see above), so two profiles running at once share web storage.
- A social sign-in's return link (`dou-tauri://oauth`) reaches only one running instance: the default profile on Windows, one chosen by the OS on macOS. When that instance did not start the sign-in (no start waiting, or a start for another provider or nonce), it offers the link over `shell.sock` (`sign_in_link`, off the UI thread; the 2 s limit per profile holds on macOS and Linux only, since the Windows named pipe is opened and read with no deadline, so a profile that hangs there holds the search but never the window) to the stage's other profiles in menu order, and the one whose start it is signs in and comes to the front; only when none takes it does the receiving instance show `NOT_STARTED` as before ([Bridge](../bridge/README.md#social-sign-in)). A profile running from a folder outside `~/.dou` is not in that list, so a sign-in started there can still be lost while another profile runs.
- Each profile that signs in to an account turns on its own Open at Login in a release build, as the default one does; turn it off in that profile's tray menu.

## App source

`--app <folder|URL>` chooses what the main window loads and is saved in `app.json`; without it the saved value is used, and without that the default web.

- A URL must be `https`, or `http` on `localhost`.
- A folder must hold an `index.html`. The shell serves it from `http://localhost:<port>/` (GET and HEAD only, no directory escape, symlinks out of the folder refused, unknown paths without an extension fall back to `index.html`). The port is saved and reused so the origin, and its localStorage, stay stable; if it is taken a new one is saved.

A release build accepts only the DoU web here (the production and dev hosts, or the address baked with `DOU_WEB_URL`) and refuses a folder, so neither `app.json`, `--app` nor `shell.sock` can hand the bridge, and with it the vault, to another origin. Each refusal, and a source that does not parse at all, writes one `warn` line to `shell.log` naming where the source came from, its origin (no path, query or token) or folder, and what the shell does instead: a saved `app.json` source falls back to the default web, `--app` stops the start, `shell.sock` keeps the running source. A debug build accepts any of the above.

Changing the source restarts the shell: origin, capability and init script are fixed at start.

## Mini-app under development

`--mini-app <folder|URL>` opens a mini-app in the mini-app window ([bridge](../bridge/README.md#mini-apps)) once the main web has loaded, and is saved in `app.json` as `miniApp`, so the next start opens it again; `--mini-app none` forgets it. A folder is served like `--app` (index page fallback, no escape from the folder) from `http://localhost:<port>`; the port is saved as `miniPort` and reused so the origin, and its storage, stay the same. A URL is `https`, or `http` on `localhost`. The page is trusted as a reviewed mini-app, so `/.well-known/chatic-app.json` in the folder sets its title and display. The main window loading a new page closes it, so it opens after the first full web load only.

## Logs

The init script hooks `console.*`, `error` and `unhandledrejection` on the web origin and sends each to the `log_event` command, which the web capability allows; the one rejection it drops is the notification plugin's refused permission probe ([Bridge](../bridge/README.md#path)). `log_event` checks the caller's origin, cuts a line at 4 KiB and drops more than 200 events a second. A release build writes only `warn`, `error` and `uncaught` and drops `log`, `info` and `debug` before they count against that limit; a debug build writes every level. Messages are written as they are, so a page that prints a secret to the console leaves it in `webview.log`. `shell.log` and `webview.log` rotate at 1 MiB and keep three older files.

## shell.sock

A Unix socket (mode 0600, in the 0700 profile folder) or, on Windows, a named pipe with a random name that rejects remote clients. Newline-delimited JSON-RPC 2.0, one request per line.

| Method            | Params                                     | Result                                                                                   |
| ----------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `reload`          | none                                       | `{ reloaded }`                                                                           |
| `app_source`      | `{ set? }`                                 | the current source, or `{ restarting, source }`                                          |
| `screenshot`      | `{ scope? }`: `window` (default) or `page` | `{ format: "png", base64 }` of the whole window, or of the DoU page alone                |
| `logs_tail`       | `{ file?, lines? }`                        | `{ file, lines }` (`shell`, `webview`; 100 lines)                                        |
| `mini_app_open`   | `{ source }`                               | the opened view: `{ viewId, url, origin, trust, title, dev }` (folder or URL, not saved) |
| `mini_app_list`   | none                                       | `{ views }`, none or one                                                                 |
| `mini_app_close`  | `{ viewId? }`                              | `{ closed, viewId }`; without `viewId` the open one closes                               |
| `focus`           | none                                       | `{ focused }`                                                                            |
| `second_instance` | `{ argv }`                                 | `{ accepted }`                                                                           |
| `sign_in_link`    | `{ url }`                                  | `{ accepted }`: whether this profile's sign-in owns the link; it is never passed on      |
| `push_token`      | `{ token }`                                | `{ accepted }`; `null` means push is off in the sidecar ([Push](#push))                  |
| `push_message`    | `{ title?, body?, deeplink?, data }`       | `{ accepted }` ([Push](#push))                                                           |
| `studio.get`      | none                                       | the Studio state, app settings, source and devices ([studio](./studio.md#surfaces))      |
| `studio.set`      | `{ key, value }`                           | `{ key, rev, applied }`; refused outside the agent's areas ([studio](./studio.md))       |
| `studio.events`   | `{ cursor?, timeoutMs? }`                  | `{ cursor, events, dropped, reset }`, waiting up to 30 s ([studio](./studio.md#events))  |
| `studio.push`     | `{ title, body?, roomId? }`                | `{ delivered }`: `inapp`, `os` or `off` ([studio](./studio.md#notify-and-test-push))     |

Callers of `shell.sock` count as an agent for the [Studio permission table](./studio.md#permissions): `screenshot` needs the `shot` area and `logs_tail` the `logs` area, both allowed by default, and `app_source` with `set` needs the `env` area, off by default; a refusal names the area.

The screenshot is taken by the webviews (`takeSnapshot` on WKWebView, `CapturePreview` on WebView2) in `crates/capture`, so it needs no screen recording permission and has no native window chrome. The `window` scope takes the Studio webview, which draws the title bar and the panel across the whole window, and lays the DoU page over it at the page's place in the [layout](../studio/README.md), scaled to the snapshot's pixel ratio; with the panel open, the panel is filled with a solid colour unless the agent may read both `logs` and `events` ([permissions](./studio.md#permissions)). `page` is the DoU webview alone.

`dou-shellctl --profile <dir> <reload|focus|app-source [value]|mini-app <open <folder|url>|list|close [viewId]>|screenshot <out.png> [window|page]|logs [name] [lines]|studio <get|set <key> <value>|events [cursor] [timeoutMs]|push <title> [body] [roomId]>>` is a small client for it.

## Node sidecar

The sidecar uses `--parent-pipe` and the `build-sidecar` target of `apps/cli`. The control sockets are Unix sockets; on Windows the MCP request from the Studio Agent tab has no read timeout yet.

The shell starts `dou --profile <dir> --parent-pipe serve`, adding `--dev` when its own stage is not `prod`, and keeps its stdin pipe open: when the shell dies the pipe closes and dou exits, so no orphan keeps `mcp.sock`. It stops dou on exit. On Windows it starts dou with `CREATE_NO_WINDOW`, so no console window opens. Output goes to `logs/node.log` (rotated like the others, readable with `logs_tail` and `dou-shellctl logs node`).

- **Where dou comes from:** in a debug build `DOU_CLI_NODE_SCRIPT` (a built `main.mjs`, run with `node` or `DOU_CLI_NODE`), else `DOU_CLI_BIN`; otherwise `dou` beside the app executable (the bundled single executable). If none exists the shell logs it and runs without MCP.
- **One engine per profile:** before each start the shell tries the profile's `mcp.sock` (on Windows, the pipe `mcp.pipe` names). When something answers, another dou, for example one `dou start` left running under launchd or a Windows Task Scheduler task, already serves the profile: the shell starts none, reports `attached` and checks again every two seconds. When that dou stops, the shell starts its own. The attached dou finds `shell.sock` in the same folder, so the screen tools and pushes reach this app. Quitting the app never stops a dou it did not start. Pairing still pauses only the shell's own dou; while attached, `dou pair` runs beside the other one.
- **Crashes:** a stopped dou restarts after 1, 2, 4 … 30 seconds. A run of a minute or more resets the count; after eight quick failures the shell stops trying and the Studio Agent tab shows the failure.
- **Pairing:** the running sidecar pairs through `dou/pair/start` on `mcp.sock`; the shell starts no second process.
- **`dou-mcp --profile <dir>`:** a byte pipe from stdin and stdout to `mcp.sock`. When the socket file (on Windows, `mcp.pipe`) does not exist it waits 3 seconds, long enough for a sidecar restart; if the file is still missing it exits 1 with `DoU is not running for <profile>. Open the DoU app or run: dou start` on stderr. When the file exists but nothing answers it waits up to 15 seconds, then exits 1 with one line. Claude Code registers this command from the Connectors tab, under `dou` for a `prod` build and `dou-dev` otherwise.
- **Bundling:** `tauri.sidecar.conf.json` adds `dou` and `dou-mcp` as external binaries; `yarn nx run cli:build-sidecar` and `node apps/desktop-tauri/scripts/stage-dou-mcp.mjs` put them in `src-tauri/binaries` named by target triple, then `cargo tauri build --config src-tauri/tauri.sidecar.conf.json`. The default build does not need them. On macOS the bundler signs every binary with the hardened runtime, so `src-tauri/Entitlements.plist` grants `com.apple.security.cs.allow-jit`: without it Node in `dou` cannot allocate JIT memory and dies at start with `SIGTRAP`. It also grants `allow-unsigned-executable-memory` and `disable-library-validation`, the two other entitlements the notarized `dou` command carries, so the sidecar behaves the same under a Developer ID signature. The bundler applies one entitlements file to every binary in the app, so the shell and the Rust helpers carry them too. `.github/workflows/build-desktop-tauri.yml` runs these steps on macOS and Windows runners for a release tag or a manual run, never on a pull request; with a version it also signs, notarizes and publishes a GitHub Release. The install and release guide is in the app README. Its sidecar step takes the five `VITE_FCM_*` values from the `FIREBASE_DEV_*` or `FIREBASE_PROD_*` repository secrets of the stage it builds, the ones the Electron build uses, so the installers receive pushes. A run without those secrets builds with push off. The same step bakes the stage's endpoint preset into `dou` (`DOU_PRESET_DEV_ENV_FILE` or `DOU_PRESET_PROD_ENV_FILE`, see the cli README) from the `WEB_DEV_*` or `WEB_PROD_*` secrets the web deploy uses; without it pairing fails before any request and the Studio Agent tab cannot sign in, so the job fails when `VITE_ENV`, `VITE_HOST`, `VITE_OAUTH_ENDPOINT` or `VITE_DOU_ENDPOINT` is missing.

## Push

dou receives FCM and hands it to the shell over `shell.sock` ([cli Push](../../../cli/README.md#push)); the shell has no FCM client of its own.

- **Token:** `src-tauri/src/fcm.rs` holds the token in one slot that starts waiting when a sidecar was found and off when not. `push_token` fills it (`null` turns it off); a token that differs from the one held is pushed to the web as `OnFetchFcmToken`, the same token again is not. `FetchFcmToken` reads the slot ([bridge](../bridge/README.md#simple-handlers)). The log has the token length, never the token.
- **A push:** `push_message` cuts the title to 200 and the body to 1000 characters and keeps only string `data` values. With the Studio's `notify.mode` at `auto` (the default) and the main window visible, focused and not minimised, the push goes to the web as `OnReceiveNotification` with `{ notification: { title, body, data } }`, the shape the Electron shell sends, and the web shows its in-app banner. Otherwise the shell shows an OS notification with the same presenter `ShowNotification` uses; a push with no title shows nothing. `inapp` and `os` force one route and `off` only logs ([studio](./studio.md#notify-and-test-push)).
- **A click:** the OS notification carries the room path, worked out the way the mobile app reads a push: `link`, then `clickAction`, then `deeplink`, the scheme stripped and `cid`, `sid` and `chatId` added from `data` when the path lacks them; a push with no link and type `cloud` opens `/?cid=…`. Only a path that starts with `/` and is at most 2048 characters is kept. `tauri-plugin-notification` reports the click through `on_action` (`tap`); the shell then shows the main window, or opens a new one when it was closed, brings the app to the front, and pushes `OnNavigate` with `{ path }` to the profile whose id the notification carries (`profile`, the selected profile when it has none; a profile not open here only writes a `shell.log` line). A new main page load clears the bridge's ready flag, so `OnNavigate` waits for the page to listen again. Windows reports a click only while the toast is on screen, not from the Action Center. A debug run on macOS shows its notifications under the Terminal app, since the plugin uses that bundle id outside a built app.

## Tray and shortcut

The app has one window with two webviews: `studio` behind and the DoU webview `main` on top ([studio](../studio/README.md)). Compact, it opens at 420×860, the proportions of a phone, can shrink to 360×560 and has no maximum size; the DoU webview fills it below the title bar. Widened, the web's column grows to 960px and its sheets become centred panels; the web does this itself when it sees `CHATIC_APP_APPLICATION` `chatic-desktop-tauri` (`apps/web` `docs/shell/layout-shell.md`). Expanded, the window is about 1400×860 with the DoU webview as a phone in the stage and the 500px Studio panel beside it. `tauri-plugin-window-state` keeps the window's position for the next start; the mode sets the size. The plugin's save at quit refreshes only webview windows, and this window is a plain window with child webviews, so what is saved is what its move and resize events last recorded: the position and size are kept, but a window still maximised or full screen at quit is not remembered as such. The panel does not open by itself at start: the app starts as a guest and the account is connected later from the Studio Agent tab. `DOU_OPEN_STUDIO` set in the environment of a debug build opens it expanded at start.

The app lives in the menu bar on macOS and in the tray on Windows and Linux, so the dou sidecar, and with it `mcp.sock` for agents, keeps running while no window is open. The tray menu starts with a status line that cannot be clicked (Signed in, Signed in · shared with the dou command, Using DoU as a guest, Using DoU as a guest · shared with the dou command, Starting…, Not signed in — open Studio, DoU stopped — see Studio), read from `dou/status` every three seconds, then has Open DoU (the window, compact), Show Studio (opens the window with the panel expanded; the Studio menu item with `CmdOrCtrl+Shift+A` toggles the panel instead), Open at Login (a check item) and Quit DoU; a left click opens the window. The shortcut `CmdOrCtrl+Alt+D` shows the main window, or hides it when it is visible and focused. If another app already owns the shortcut, the app logs that and runs without it.

Closing a window closes it, but closing the last one does not quit: the app and its sidecar keep running, so agents keep their MCP server and pushes still arrive. On macOS the Dock icon goes away when the last window closes and comes back when any window starts loading a page, whether it opened from the tray, the shortcut, a notification click, a second launch or an agent's `mini_app_open`. AppKit ignores a hide that comes within a second of a show, so a window closed that quickly can leave the icon; a Dock click then opens the main window. Quit DoU in the tray, or Cmd+Q while a window is open, ends the app and stops dou with it; on Windows and Linux the tray Quit is the only way. When the main window is gone, the tray entry, a left click, the shortcut, a notification click and a second launch open a new one. Showing the main window this way also brings the app to the front on macOS, which does not happen by itself when another app is active.

### Open at Login

`tauri-plugin-autostart` registers the app to start at login: a LaunchAgent plist in `~/Library/LaunchAgents` on macOS, a value under the `Run` key on Windows (the current user's; an elevated run writes the machine-wide one, which starts DoU for every user), and `~/.config/autostart/<label>.desktop` on Linux, which CI does not build. The label is the bundle identifier for the default profile and the identifier with eight hex digits of the profile path for a `--profile` one; a debug build adds `.debug`, so it never replaces an installed build's registration. The `--profile` path is resolved once at start (absolute, symlinks resolved on macOS and Linux) and passed back as `--profile <dir>`, quoted on Windows, so each profile starts itself under one label however it was typed. The check item shows whether that registration exists. A start at login opens the main window like any other start.

- **Default:** a release build turns it on by itself the first time the engine reports a signed-in account, not the device guest the app starts as (`dou/status` on `mcp.sock` with `signedIn` and no `guest`, asked every 10 seconds until then and only while a sidecar exists). A debug build never turns it on by itself, so a development binary is not left starting at login.
- **A person's choice wins:** turning it on or off in the tray, or the automatic turn-on, writes `login-item.json` (`{ "decided": true }`) in the profile; after that the app never turns it on or off by itself. The automatic turn-on reads the file again after the status answer, so a toggle made while it waited wins.
- **A stable path only:** the registration names the executable inside the app bundle. An app started from an App Translocation path or from a mounted disk image (`/Volumes/…`) is not registered; the check stays off, the log says why, and the automatic turn-on tries again on a later start. While it is on, every start from a stable path rewrites the registration, so moving the app keeps it working. A profile path holding `&`, `<`, `>` or `"` is not registered either.
- **Restarts:** a restart from `shell.sock` (`app_source` with `set`) starts the new shell in its own process group, as does a profile opened from the menu, because launchd ends every process left in a login item's group when the old shell exits.
- The webview capabilities grant none of the plugin's commands; only the tray changes it.

## Updater and build values

| Build env                                 | Effect                                                                                                                                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DOU_UPDATE_FEED` and `DOU_UPDATE_PUBKEY` | both set: the updater checks the feed every 30 minutes and verifies downloads with the key. Either missing: the updater is off, no check runs, and `StartUpdateDownload` answers `success: false`. |
| `DOU_BUILD_NUMBER`                        | digits; becomes `CHATIC_APP_BUILD_NUMBER`. Anything else, or unset, gives `1`.                                                                                                                     |

`CHATIC_APP_SHOULD_UPDATE` stays `false`: it is the web's forced-update flag, and Electron also leaves it `false`. An available update reaches the web as `OnUpdateStatus`. The public updater key is `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`. The feed is the first entry of `plugins.updater.endpoints`: `latest.json` of the `desktop-tauri-dev-updates` release in `tauri.conf.json` and of `desktop-tauri-prod-updates` in `tauri.prod.conf.json`. Only a release run of the workflow copies the two into `DOU_UPDATE_PUBKEY` and `DOU_UPDATE_FEED`, and sets `DOU_BUILD_NUMBER` to the run number, so local and pull request builds keep the updater off. The repository holds no private key: the release run reads it from the `DESKTOP_TAURI_UPDATER_KEY` secrets as `TAURI_SIGNING_PRIVATE_KEY`.

## Tests that catch drift

- `handlers/mod.rs`: `HANDLED` equals the set of names the handlers register (plus `WebAppReady` and `Ping`).
- `command_drift_tests.rs`: every command in `generate_handler!` is in `build.rs`, every `agent_*` and `studio_*` command is granted to the `studio` webview in `capabilities/studio.json`, the `studio` webview is not granted `bridge_request`, and no Ask command is registered.
- `bridge.rs`: `caller_is_web` refuses every origin but the web's (userinfo and suffix tricks, plain http, `tauri://`, localhost).

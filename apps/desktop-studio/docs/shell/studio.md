# Studio state

The Studio changes the environment the DoU web runs in: the screen it is drawn on, the network, how pushes show, the app's own settings, checkout, and a theme drawn over the design tokens. Every change goes through one state in the shell (`src-tauri/src/studio/`), whoever asks: the Studio view through Tauri commands, an agent through `shell.sock` (and the MCP tools on top of it), or `dou-shellctl`. Names follow the virtual shell (`@lemoncloud/hybrid-shell`) where it has one, so a scenario reads the same against either shell.

## State

The state is kept in `studio.json` in the profile folder, read at start and written on every change (a write to a temporary file, then a rename). A missing or broken file starts from the defaults; a missing field takes its default. `net` and `notify` start at their defaults on every launch whatever the file holds, so an agent that took the app offline or silenced it cannot leave it that way past a restart.

| Part       | Fields                                                                           | Default                                          |
| ---------- | -------------------------------------------------------------------------------- | ------------------------------------------------ |
| `screen`   | `view`, `device`, `width`, `height`, `webWidth`, `webHeight`, `zoom`, `safeArea` | `device`, `iphone-15` 393×852, 1280×800, 100, on |
| `net`      | `offline`, `latencyMs`                                                           | online, 0                                        |
| `notify`   | `mode`                                                                           | `auto`                                           |
| `checkout` | `mode`, `sandbox`                                                                | `none`, off                                      |
| `theme`    | `preset`, `tokens`, `saved`, `skin`, `skins`                                     | no preset, no tokens, no skin                    |
| `perms`    | one boolean per area                                                             | see [Permissions](#permissions)                  |

`rev` counts changes. The app settings are not copied into `studio.json`: they live in the bridge's `config.json` ([bridge](../bridge/README.md#shell-data)), and `studio.get` reads them from there. The app source is the one `app.json` holds ([App source](./README.md#app-source)).

Device presets are the virtual shell's (`iphone-15`, `iphone-15-pro-max`, `iphone-se`, `iphone-duo`, `galaxy-s23`, `pixel-7`, `tablet`) plus `ipad-mini` (744×1133); `{ width, height }` sets a custom size.

## Keys

`studio.set` and `studio_set` take one `key` and one `value`. An unknown key answers `unknown_key`, a value of the wrong type or range `bad_value`; neither changes anything.

| Key                    | Value                                                          | Area       | Applies                                              |
| ---------------------- | -------------------------------------------------------------- | ---------- | ---------------------------------------------------- |
| `screen.view`          | `device` or `web`                                              | `screen`   | stored, event                                        |
| `screen.device`        | a preset id, or `{ width, height }` (240–3840)                 | `screen`   | stored, event                                        |
| `screen.webWidth`      | 240–3840                                                       | `screen`   | stored, event                                        |
| `screen.webHeight`     | 240–3840                                                       | `screen`   | stored, event                                        |
| `screen.webSize`       | `{ width, height }`, each 240–3840                             | `screen`   | stored, event                                        |
| `screen.zoom`          | 50–200 (percent)                                               | `screen`   | stored, event                                        |
| `screen.safeArea`      | boolean                                                        | `screen`   | stored, event                                        |
| `net.offline`          | boolean                                                        | `net`      | live                                                 |
| `net.latencyMs`        | 0–30000                                                        | `net`      | live                                                 |
| `notify.mode`          | `auto`, `inapp`, `os` or `off`                                 | `notify`   | next push                                            |
| `checkout.mode`        | `none` or `web`                                                | `checkout` | reload                                               |
| `checkout.sandbox`     | boolean; `true` only in a debug or dev-stage build             | `checkout` | reload                                               |
| `theme.preset`         | `none`, `light`, `dark` or a saved name                        | `theme`    | live                                                 |
| `theme.token.<--name>` | a CSS value; `null` removes the token                          | `theme`    | live                                                 |
| `theme.tokens`         | `{ "--name": value }`, or `null` to clear                      | `theme`    | live                                                 |
| `theme.reset`          | anything; clears the preset and the tokens                     | `theme`    | live                                                 |
| `theme.save`           | a name (`a-z`, `0-9`, `-`, not `light` or `dark`)              | `theme`    | live                                                 |
| `theme.remove`         | a saved name                                                   | `theme`    | live                                                 |
| `theme.skin`           | `none` or a saved skin name                                    | `theme`    | live                                                 |
| `theme.skin.import`    | the contents of a `.dou-skin.json` file; saves it and shows it | `theme`    | live                                                 |
| `theme.skin.remove`    | a saved skin name                                              | `theme`    | live                                                 |
| `app.<config key>`     | the key's type; `null` clears it                               | `app`      | reload                                               |
| `env.source`           | `prod`, `dev`, a URL, a folder or `default`                    | `env`      | this profile's page reopens                          |
| `env.stage`            | `prod` or `dev`                                                | panel only | a profile of that stage is shown in the focused pane |
| `env.server`           | `prod`, `dev`, `local` or `{ server, web }`                    | panel only | [Server and screen](#server-and-screen)              |
| `panel.expanded`       | boolean; not in a `batch`                                      | `screen`   | the window, event                                    |
| `perms.<area>`         | boolean                                                        | —          | [Permissions](#permissions)                          |
| `batch`                | a list of up to 64 `{ key, value }`                            | each key's | together, one reload                                 |

`device` and `zoom` are accepted for `screen.device` and `screen.zoom`, the virtual shell's names.

`panel.expanded` opens or closes the Studio panel, as the panel button does; it is not part of the stored state, so it does not survive a restart, and `studio.get` reports it as `panel.expanded`. A compact window ignores the screen frame, so an agent opens the panel to see a device or web layout it set in a window screenshot. It does not count as a state change, so the reply carries the `rev` as it was. A change through `studio.set` records a `changed` event (or an `error` event when refused); the panel button, the menu and the tray open or close the panel without one. The panel draws its new layout a moment after the reply, so an agent waits briefly before a screenshot.

`batch` applies its keys in order to one copy of the state and stores it once, or refuses all of them with the first refusal. Each key is checked as if set alone and records its own `changed` event. The effects are merged: config writes happen together, then at most one reload, and a live update is skipped when a reload follows. The App settings tab's All to defaults uses it.

The `app.*` keys are the ones `libs/foundation/config` lets the shell write (`writableBy` holds `shell`): `ui.theme`, `ui.language`, `ui.blurLastMessage`, `ui.onboardingCompleted`, `debug.overlayEnabled`, `debug.mockService.mode`, `debug.mockService.baseUrl`, `debug.overlay.backdropOpacity`, `debug.overlay.contentOpacity`, `log.upload.enabled`, `log.upload.hold`, `log.keepDebug`, `log.console.mirror`, `log.perf.runId`, `system.overridesUnlocked`, `system.remote.enabled`. `checkout.sandbox` is written through `checkout.sandbox`, not `app.*`. The `port.*` adapter choices are shell-writable too but cannot be set here: they swap the session engine and are not a toggle. They still travel in the bag below. A test finds every registry file and fails when these lists drift.

## Apply

The web view is reached through one helper, `studio::target`, a profile's DoU webview (`main:<profile id>`); the Studio state, its events and `studio.json` belong to that profile. It uses `Manager::get_webview`, which is behind Tauri's `unstable` feature; the app enables it because the single window holds the DoU and Studio views as child webviews, which needs the same feature. With it, the Windows unit-test executable links comctl32 entry points that exist only in Common Controls 6, so on Windows with MSVC `build.rs` embeds `src-tauri/windows-app-manifest.xml` (the Tauri default manifest) into every executable with `/MANIFEST:EMBED` and `/MANIFESTINPUT`, and tells `tauri-build` to skip its own copy, which it links into the app binaries only.

The page gets a mirror of the state: `{ launch, rev, offline, latencyMs, css, skin, safe, checkout, bag }`. `launch` is a random id per shell start and `rev` counts the mirrors sent in this launch (the one in the init script is 0). The init script carries the Studio runtime and that first mirror; at document start it takes the copy in the page's `localStorage` (`dou.studio.shell`) instead only when the copy has the same `launch` and a higher `rev`, so the settings hold before the web's first script on every load, and a copy left by an earlier launch, or forged by the page, never outlives a restart. The shell sends a fresh mirror, which also refreshes the stored copy, when a page load finishes, on every Studio change and after every `SaveConfigValue` or `ClearConfigValue`, so a setting the web saves comes back on its next reload. A live change is applied with one `eval`; a change the web reads only at start is applied and then the page reloads.

- **Network.** The runtime wraps `fetch`, `XMLHttpRequest` and `WebSocket` on the web origin, the semantics of the virtual shell's `net.offline`: offline, `fetch` rejects with `TypeError('Failed to fetch')`, an XHR fires `error` and `loadend`, a new socket fails with `error` and `close` (1006), open sockets are closed the same way, `navigator.onLine` is false and `offline` fires; coming back fires `online`. `latencyMs` delays each request and each socket send. Requests that are not `http(s)` or `ws(s)`, and the shell's own `ipc.localhost`, pass untouched, so the bridge keeps working. Images, media and `EventSource` are not covered. The engine's own connection is not affected by this; that is a separate switch in the engine.
- **Theme.** The effective tokens (the preset's, then the edited tokens over them) become one `<style id="dou-studio-theme">` rule, `:root:root { … }`, which wins over both the light `:root` and the `.dark` values. `light` and `dark` are read from `libs/design-system/tokens` at build time. A name must be `--` and `a-z0-9-`; a value may hold only letters, digits, spaces and `# % . , ( ) - + * _ /`, no comment, and only the functions `hsl`, `hsla`, `rgb`, `rgba`, `var`, `calc`, `min`, `max`, `clamp`, `oklch` and `oklab`, so it cannot close the rule or load anything. Without tokens the style element is removed.
- **Skin.** The Studio hands the chosen skin over and computes nothing: it sets `window.CHATIC_APP_SKIN` (`null` without one) and dispatches `dou:skin` on the window when it changes. The web turns it into colours and corners ([the web's theme document](../../../web/docs/shell/theme.md#skins)). A preset or an edited token is a later layer and covers the skin; the panel says so and `theme.reset` clears that layer only. `studio/skin.rs` checks a file before saving it: the format, the version, a name, only known knobs, only `H S% L%` values, 64 KiB at most, 20 skins a profile. Its knob list must equal `THEME_KNOBS` of the web, which a test reads. Export writes the saved skin through the system's save dialog, and importing that file gives the same skin.
- **App settings.** The value is written to `config.json` as JSON text, the store `SaveConfigValue` uses, and the page reloads. Every shell-writable key present in `config.json`, `port.*` included, reaches the page as `CHATIC_APP_CONFIG_BAG`, the global the phone shell injects, which the web reads at start into its shell lane (above its local lane).
- **Checkout.** `CHATIC_APP_CAPABILITIES.checkout` is `[]` for `none` and `['web']` for `web`: `globals.rs` reads it through `studio::globals_patch()` when the init script is built, and the runtime replaces it on each load. The page reloads to pick it up. A release build that is not on the dev stage refuses the sandbox and drops `checkout.sandbox` from the bag.
- **Screen.** Stored, then the window lays the view out again ([studio](../studio/README.md#layout)): the `main` webview takes the frame's size times the zoom, scaled down whole to fit the stage, and `Webview::set_zoom` keeps the page at the frame's CSS size. In the device layout with `safeArea` on and the panel expanded, `safe` carries the preset's top and bottom insets and the runtime sets `--safe-top` and `--safe-bottom` on the root element, the variables the phone shell injects; otherwise it removes them. A new mirror is sent only when the insets change.
- **Stage.** `env.stage` does not rewrite the profile folder's `stage` file: a folder's node data, device id and vault belong to the stage `dou` recorded for it. Choosing the other stage shows a profile of that stage in the focused pane, the one already hosted or else that stage's default folder (`~/.dou/dev` or `~/.dou/prod`), opening it when needed, and answers `{ stage, switched, dir }`. An agent's `studio.set` of the key is refused; the hub opens a profile of another stage with `profile_create` or `profile_show`.
- **Server.** `env.server` picks the server this profile's engine uses and moves the screen with it ([Server and screen](#server-and-screen)).
- **Source.** `env.source` goes through the same path as `shell.sock` `app_source`: only this profile's page reopens on the new source ([Changing the source](./README.md#changing-the-source)).

Every change emits the event `studio-changed` to the `studio` webview only, with what `studio.get` returns. Besides the state, the app settings, the source, `envFile` (`{ stage, present, origin }`, `origin` being `build`, `file` or `local`), `engine` (`{ status, reason?, message? }`, `reason` being `no_server` for an engine with no server address), `server` ([Server and screen](#server-and-screen)), the devices and the keys, that carries `panel` (whether it is expanded) and `tokens`: the `light` and `dark` preset tokens and the `effective` ones, for the Theme tab.

## Server and screen

The Environment tab picks two things per profile, apart: the **server**, where this profile's engine (shown as "background" in the panel) sends and reads messages, and the **screen**, the web the profile's window shows. Each server has its web: production `https://dou.chatic.io`, development `https://dou-dev.chatic.io`, and the local web, a web served on this computer and built for the local server (default `http://localhost:5023`).

- **Production and development** are the stages as before: picking the stage the profile already has changes nothing on the engine, and picking the other one shows a profile of that stage ([Stage](#apply)).
- **Local server** is the DoU backend harness running on this computer, with one entry at `http://127.0.0.1:18000`. It has a profile of its own: a profile of the window's stage whose `dou.env` is the local server env below. Picking it shows that profile (the one already in the window first, else the first in folder order) and, when there is none, creates one named "Local server" ("로컬 서버" in Korean) and writes the env into it before its engine starts. The profile that was shown keeps its folder, account and env file. The engine starts with `DOU_PUSH=off` while the env is on, so it registers no push token with a real push service.
- **Data never crosses servers.** Node data, device id and vault stay in each folder, so a session signed in on the production server never reaches the local server. Picking production or development from the local server profile shows a profile of that stage that is not a local server one ([Stage](#apply)); the local server profile stays as it is. The Advanced section offers no Clear there: the env is what makes the profile the local server's.
- **The screen follows the server.** Picking a server shows its web (`local` takes `web`, a `localhost` address, default `http://localhost:5023`, opened in the local server profile when its screen is not already local); picking the server the profile already uses shows its default web when the screen was elsewhere. The screen can then be changed alone with `env.source`.
- **A release build opens the local web by address only.** It never serves a local folder as the main window, so the built-folder choice appears only in a debug build. It also refuses a `localhost` source saved in `app.json`, so after a restart the screen is back on the default web while the engine stays on the local server; the mismatch rule below catches it and offers the local web again in one click.

`studio.get` carries `server`: `{ selected, screen, mismatch, align, entry, localWeb, local }`. `selected` is the engine's server (`local` while the local server env is on, else the stage), `screen` the screen's (`prod` and `dev` by the web's origin, `local` for a `localhost` address or a folder, `null` for any other address), `mismatch` true when both are known and differ, `align` the server whose web would match. `local` is read only while the local server is selected: `{ status: "on", routes }` when `GET /` on the entry answers 2xx (`routes` counts the routes the harness lists) and `{ status: "off" }` when nothing answers within 400 ms. A `localhost` web built for the development server reads as `local`: the Studio cannot tell what a web was built for.

While the local server is selected and off, the tab shows the three steps to get it ready (Docker, starting the local server, signing in with a test account) and the terminal commands to copy. The Studio does not start or stop the harness itself.

An agent cannot set `env.server`; it reads `server` from `studio_get` to check that the screen and the engine use the same server before it verifies anything, and changes the screen with `app_source` `set` under the `env` area.

### Local server env

The engine reads its addresses from the preset baked into the build (`PRESET_KEYS` in `apps/cli/scripts/bundle-options.cjs`) with the env file over it, so the local server env overrides every baked key: one left out would keep the real server's address. A test reads `PRESET_KEYS` and fails when a baked key is missing here. No value is a secret.

| Key                          | Value                                  |
| ---------------------------- | -------------------------------------- |
| `VITE_ENV`                   | `LOCAL`                                |
| `VITE_PROJECT`               | `CHATIC`                               |
| `VITE_REGION`                | `ap-northeast-2`                       |
| `VITE_HOST`                  | `http://localhost:5023`                |
| `VITE_WEBVIEW_BASE_URL`      | `http://localhost:5023`                |
| `VITE_DOU_ENDPOINT`          | `http://127.0.0.1:18000/relay/backend` |
| `VITE_WS_ENDPOINT`           | `ws://127.0.0.1:18000/relay/sockets`   |
| `VITE_OAUTH_ENDPOINT`        | `http://127.0.0.1:18000/none/oauth`    |
| `VITE_SOCIAL_OAUTH_ENDPOINT` | `http://127.0.0.1:18000/none/social`   |
| `VITE_BACKEND_ENDPOINT`      | `http://127.0.0.1:18000/none/backend`  |
| `VITE_IAP_ENDPOINT`          | `http://127.0.0.1:18000/none/iap`      |
| `VITE_ARCHIVE_ENDPOINT`      | empty                                  |

The services the harness does not run point at `/none/...` on the entry, which answers 404, so nothing leaves the computer. The FCM keys are not addresses the engine sends messages to; push is turned off instead. The first line of the file marks it as the Studio's, which is how the Studio tells it from a person's file.

## Notify and test push

`notify.mode` decides how a push shows, for dou's pushes and test pushes alike: `auto` keeps the focus rule ([Push](./README.md#push)), `inapp` always sends `OnReceiveNotification` to the page, `os` always shows an OS notification, `off` only logs.

`studio.push { title, body?, roomId?, cid?, sid? }` builds the push dou's `push_message` delivers, with `deeplink` `chatic://channel?channelId=<roomId>` (also as `data.link`) and `cid` and `sid` in `data`, so the tap path opens the room in its own cloud and site, and runs the same delivery. The title is required; each id may hold letters, digits and `- _ . :`. It answers the route it took as `{ delivered }`. Every test push, from the Studio view or an agent, says so where the person sees it: the title starts with `[Test] ` (`[테스트] ` when the app language is Korean), cut back to 200 characters with the prefix kept, and `data.test` is `true` in the `OnReceiveNotification` event, so an agent cannot pass a test push off as a real DoU push.

`delivered: "os"` says the push took the OS route, not that the person saw it. So the answer then also carries `osNotifications`, the macOS notification setting of this app, read at that moment and never stored; `studio.get` carries it at the top level and the `push` event when its `route` is `os`:

| `osNotifications` | Meaning                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `on`              | notifications are allowed (`authorized`, `provisional`)                                                   |
| `off`             | the person turned them off (`denied`), or macOS is still asking them                                      |
| `unknown`         | not asked yet, no answer within 500 ms, not run from an app bundle (a debug run, a test), or not on macOS |

Reading it never asks for permission; the first push that goes to the OS while the person has not chosen yet does ([OS notifications](./README.md#os-notifications)), and its answer says `unknown` or, once the question is up, `off`. The push takes the OS route whatever the value is, and one that is not shown because it is `off` or macOS refused it, real or test, writes one `shell.log` line without its title or body. `on` does not promise a banner: a banner style of None and a Focus mode are not read. The Notifications tab warns on `off` only ([Tabs](../studio/README.md#tabs)); its button calls `studio_notification_settings`, which opens this build's page in System Settings and is served to the Studio view alone, not to `shell.sock` or the MCP tools.

## Permissions

Calls from the Studio view may change anything, the table included. Calls from `shell.sock` (an agent, the MCP tools, `dou-shellctl`) act only inside allowed areas and may turn an area off but never on. `chat` stays off for everyone, the Studio view included, until it has a method: turning it on answers `unavailable`, and a stored `true` is read as off. A refusal answers `not_allowed` with the area (`the agent may not change net`, or `may not read` for `logs`, `events` and `shot`).

| Area       | Default | Covers                                                                                                             |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| `screen`   | allowed | `screen.*`, `panel.expanded`, `profiles.list`, `profiles.show`, `profiles.split`, `profiles.close`, `window.place` |
| `net`      | allowed | `net.*`                                                                                                            |
| `notify`   | allowed | `notify.*`, `studio.push`                                                                                          |
| `logs`     | allowed | `logs_tail`                                                                                                        |
| `events`   | allowed | `studio.events`                                                                                                    |
| `shot`     | allowed | `screenshot`, `page.query`, `page.expect`, the panel covered unless `logs` and `events` allowed                    |
| `theme`    | allowed | `theme.*`                                                                                                          |
| `app`      | allowed | `app.*`                                                                                                            |
| `checkout` | allowed | `checkout.*`                                                                                                       |
| `env`      | off     | `env.source`, `app_source` with `set` (`env.server` is panel only)                                                 |
| `input`    | allowed | `page.scroll`, `page.click`, `page.type`, `page.key`, `page.navigate`                                              |
| `eval`     | off     | `page.eval`, on a profile showing a local web only                                                                 |
| `chat`     | off     | sending chat from the page (no method yet)                                                                         |

`studio.get` is always allowed.

The defaults apply to a profile with no `studio.json` and to one whose file cannot be read. The file is written on the first Studio change with the table as it is then, so a profile that has one keeps its stored values when a default changes; the person turns an area on in the Agent tab. An area the file does not name, such as `input` in a file a Studio older than that area wrote, reads as the default, and the Agent tab shows its switch off until it is set once.

`input` lets an agent operate this profile's DoU page with script events ([Page input](./README.md#page-input)). It is allowed by default, and typing into the composer and pressing Enter, or clicking Send, sends a message as the person without the room posting permission; turn it off in the Agent tab to stop that. Turning it back on asks first and says so. `dou connect claude` also keeps `page_type` and `page_key` in Claude Code's `permissions.ask`, so each one is approved in the chat even with `input` on; `page_scroll` and `page_click` rely on the area alone.

`eval` lets an agent run its own script in this profile's DoU page ([Page script](./README.md#page-script)), which can read and change everything the profile's account and storage hold. Turning it on in the Agent tab asks first and says so. Even with it on, `page.eval` runs only while the profile shows a local web (`localhost` or `127.0.0.1`), and Claude Code asks before every `page_eval`. The account stays with the profile when its source changes, so turn it on for a test profile, not one signed in to a real account.

## Events

A ring of the last 500 entries, each `{ cursor, at, kind, data }`, with a cursor that only grows:

| Kind      | Data                                                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `changed` | `{ key, value, origin }`, `origin` `person` or `agent`                                                                                                                                     |
| `error`   | `{ key, origin, error: { code, message, area } }`: a refused change or a failed apply                                                                                                      |
| `push`    | `{ test, route }`, plus `title` and `origin` for a test push and `osNotifications` when `route` is `os`; a real push carries no text                                                       |
| `page`    | `{ event: "finished", path }`                                                                                                                                                              |
| `screen`  | `{ rev, change, panes, focused, arrangement }`: the panes, the focus, the weights or the window placement changed ([Layout and window placement](./README.md#layout-and-window-placement)) |

`studio.events { cursor, timeoutMs }` answers the entries after `cursor`, or waits up to `timeoutMs` (at most 30 s) for one. `dropped` counts entries that fell out of the ring since `cursor`; `reset` is true when `cursor` came from an earlier run, and the whole ring comes back.

## Surfaces

| Tauri command        | Params                                  | shell.sock                                          |
| -------------------- | --------------------------------------- | --------------------------------------------------- |
| `studio_get`         | none                                    | `studio.get`                                        |
| `studio_set`         | `{ key, value }`                        | `studio.set`                                        |
| `studio_events`      | `{ cursor, timeoutMs? }`                | `studio.events`                                     |
| `studio_push`        | `{ title, body?, roomId?, cid?, sid? }` | `studio.push`                                       |
| `studio_perms_set`   | `{ area, allowed }`                     | `studio.set` with `perms.<area>` (narrowing only)   |
| `studio_skin_export` | `{ name }`                              | none; asks where to save, then writes the skin file |
| `studio_logs`        | `{ file, lines? }`                      | `logs_tail`                                         |

The commands are granted to the webview labelled `studio` only (`capabilities/studio.json`, with the panel and Agent tab commands). Over `shell.sock` a Studio error is JSON-RPC code `-32010`, with the message `<code>: <text>` and `error.data` `{ code, message, area }`.

```sh
dou-shellctl --profile <dir> studio get
dou-shellctl --profile <dir> studio set net.offline true
dou-shellctl --profile <dir> studio set screen.device '{"width":500,"height":900}'
dou-shellctl --profile <dir> studio events 0 10000
dou-shellctl --profile <dir> studio push "Alex" "hi" <roomId>
```

The value is read as JSON and taken as text when it does not parse; `events` waits at most 25 s, under the client's read timeout.

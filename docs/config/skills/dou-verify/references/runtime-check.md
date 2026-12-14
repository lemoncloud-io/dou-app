# Runtime check (DoU Studio)

For a change no scenario covers yet, or when the behaviour is still being explored. Run it in DoU Studio, the
desktop shell that loads the web and answers the bridge from Rust ([`apps/desktop-studio/README.md`](../../../../../apps/desktop-studio/README.md)),
not in a plain browser tab. Afterwards, turn what you did into a scenario ([`dou-e2e`](../../dou-e2e/SKILL.md))
unless the report says why it cannot be one.

Studio does not replace a device: real store purchase, entry from an OS deep link or App Link, OS push delivery,
camera, keyboard, safe area, splash and anything under `apps/mobile` go to a simulator ([`device.md`](./device.md)).
Scripted bridge and routing checks (a virtual push tap, link, back, resume, the virtual store) stay in the virtual
shell ([`shell.md`](./shell.md)).

## Find Studio

| What is checked                       | Studio to use                                                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| the deployed dev web (`dou-dev`)      | installed `/Applications/DoU Studio Dev.app`                                                                                                     |
| the deployed prod web, asked for prod | installed `/Applications/DoU Studio.app`                                                                                                         |
| this checkout's web (dev server)      | installed `DoU Studio Dev.app` with `--app http://localhost:5003`, from the first release that takes a loopback source; before it, a debug build |
| this checkout's built web folder      | a debug build from this checkout: release builds refuse folders for `--app`                                                                      |
| a change under `apps/desktop-studio`  | a debug build from this checkout                                                                                                                 |

The prod app can load the dev web or a dev server too (from the release that takes a loopback source): the web
then runs as its own stage, while the shell's engine and sign-in hand-off stay prod, so sign in with a phone code.

Check before starting: `ls /Applications | grep -x 'DoU Studio Dev.app'` (or `DoU Studio.app` for prod), its version
with `defaults read "/Applications/DoU Studio Dev.app/Contents/Info" CFBundleShortVersionString`, and `cargo --version`
for a debug build. An installed release that does not take a loopback source stops the start with a `shell.log`
line `a release build refuses the --app source …`: use a debug build then. When the one you need is missing, do not
fall back to a browser tab in silence:

- **Not installed:** offer the install in one line, with the release it comes from:
  `gh release list -R lemoncloud-io/dou-app | grep desktop-studio-dev-v`, then
  `gh release download <tag> -R lemoncloud-io/dou-app -p '*macos-arm64.dmg' -D <scratch dir>`. Download only after
  the person says yes; the person drags the app to Applications ([install](../../../../../apps/desktop-studio/README.md#releases-and-install)).
- **No Rust toolchain:** offer `rustup`; same rule.

Until the person answers, check in the browser pane (console errors, failed requests, the changed screen, a
screenshot; mobile preset and dark mode for layout or theme changes) and say in the report that it was not Studio.

## Run

1. Use a profile folder of your own, never the person's `~/.dou/<stage>`: `~/.dou/verify-<topic>`. Start every
   Studio with `DOU_SHELL_OWN_PROCESS=1` in the environment, so it does not join a Studio the person has open.
2. Installed app: start its binary, not `open`, so the arguments reach it:
   `DOU_SHELL_OWN_PROCESS=1 "/Applications/DoU Studio Dev.app/Contents/MacOS/dou-studio" --profile ~/.dou/verify-<topic>`
   in the background.
3. This checkout's web: in a worktree run `yarn worktree:setup` first. Start `yarn web:start` in the background (it
   loads the root env files; plain `vite` does not), wait until `curl -sf http://localhost:5003/` answers and load
   it once, then add `--app http://localhost:5003` to the installed app's start. A release build shows the offline
   page for good when the server is not up yet; restart it. For a debug build: `npx nx run desktop-studio:rust-build`,
   then `DOU_SHELL_OWN_PROCESS=1 DOU_VAULT_KEY_FILE=1 apps/desktop-studio/target/debug/dou-studio --profile ~/.dou/verify-<topic> --app <URL or folder>`.
   A debug build has no engine, so the `dou` MCP tools and the Agent tab are off ([agent](../../../../../apps/desktop-studio/docs/agent/README.md)).
4. Drive and read it through `dou-shellctl --profile <dir>` (in `Contents/MacOS/` of the installed app, or
   `target/debug/`): `screenshot <out.png> page`, `logs webview 200`, `reload`, `app-source`. With the Studio
   connector registered, the `dou` MCP tools (`screenshot`, `logs_tail`, `studio_events`) reach it as well; clicks go
   through computer use on the Studio window. Layout and theme: the Studio panel's screen presets and theme.
5. Check, in this order: errors in `webview.log` (a release build keeps only warn, error and uncaught) and
   `studio_events`, the changed screen, then a screenshot. Studio does not log failed requests: when they matter,
   check them in the browser pane too, or name them under "not checked".
6. Capture a screenshot per state you claim, and say in words what each shows. Stop the processes you started.

Sign-in: a new profile starts as a device guest. Never pick an account or type a password; ask the person to sign in
once in that window when the check needs an account. A release build then turns on Open at Login for that profile:
ask the person to turn it off in the tray afterwards. A social sign-in's return link can reach another running
Studio; a phone-code sign-in does not depend on it.

Limits to state in the report: Studio is the desktop shell, not the phone's WebView. Name what the check did not
cover and which simulator check would ([`device.md`](./device.md)).

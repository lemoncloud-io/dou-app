# ADR-0427: A Studio profile carries its own stage and changes its web source in place

> Status: Accepted · Decided: 2026-12-15 · Scope: `apps/desktop-studio/src-tauri/src/profile_source.rs` ·
> `apps/desktop-studio/src-tauri/src/sidecar.rs` · `apps/desktop-studio/src-tauri/src/profile.rs` ·
> `apps/desktop-studio/src-tauri/src/studio/profiles.rs` · `apps/desktop-studio/ui/studio/tabs/env.js` ·
> `apps/cli/src/hub/hub.ts` · Amends: [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md)
> (engines on the build's stage, a source change restarts the shell)

## Context

One DoU Studio process hosts several profiles side by side (ADR-0405), each with its own DoU webview, bridge,
vault and engine. Two things were still fixed for the whole process. The app source (deployed web, a local
dev server) could change only by restarting the shell, because the webview's origin, the runtime capability
that lets that origin call the bridge, and the init script were set at start; a restart would close every
other profile, so a source change was refused while more than one profile was hosted. And every engine ran on
the build's stage (`--dev` from the build), so the installed prod Studio could not run a dev profile at all,
and a dev web loaded there talked to prod accounts through the prod engine.

The person wants to keep their prod profile open and, beside it, open a profile on the deployed dev web or a
local dev server, with a dev or prod engine, without building Studio. Agents work the same way through the
hub.

## Decision

1. **A source change rebuilds only that profile's webview.** The shell keeps the profile's bridge host, its
   handlers, vault and shell data, and points it at the new origin: a new `web-bridge-<id>` capability for
   that origin and webview label, a new init script, replies sent to the new origin only. It closes
   `main:<id>` and adds it again at the same pane, which the bridge sees as a page reload. The engine, the
   vault, the other profiles' webviews and every engine stay up. `shell.sock` `app_source` with `set` and the Studio `env.source` key do this, for the
   profile whose socket or panel asked, with any number of profiles hosted. `prod` and `dev` name the
   deployed webs.
2. **A profile's stage is its folder's.** The stage is the folder's `stage` file (written by `dou` on the
   engine's first boot), else the folder name (`prod`, `prod-N`, `dev`, `dev-N`), else the build's. The
   sidecar adds `--dev` from it, the default web is that stage's deployed web, and `CHATIC_APP_STAGE` follows
   it. Studio lists both stages' folders; the other stage's come after this stage's, by folder name, and the
   tabs carry a stage badge when the hosted profiles mix stages.
3. **Social sign-in and push stay with the build's stage.** The OS gives one sign-in return scheme
   (`dou-studio://` or `dou-studio-dev://`) and the sidecar one FCM project per build, so only profiles of the
   build's stage get them. A profile of the other stage is refused `OTHER_STAGE` on `OAuthLogin` (the web
   asks for a phone number) and its engine runs with `DOU_PUSH=off`.
4. **A loopback source lasts for this run only** (unchanged from the loopback rule the release build got
   before this ADR). The Studio panel, `shell.sock` and the hub may point a profile at `http://localhost:<port>`
   or `http://127.0.0.1:<port>`; `app.json` keeps it, but a release build's plain start refuses a loopback
   source from `app.json` with a `warn` line and loads the default web. IPv6 and, in a release build, folders
   stay refused.
5. **The hub opens a new profile on a source.** `profile_create { stage?, source? }` creates the next folder of
   that stage and, with a source, asks Studio to open it there (`profile_open { dir, source }`). Studio takes a
   source on open only for a folder that holds nothing but its `stage` and `profile.json`, so the `env` area
   still guards every profile that has been used.

## Consequences

- Tauri capabilities can be added at run time but not removed, so the previous origin stays in the ACL of
  that webview label until the process quits. Every command the page may call checks the bridge's current
  origin (`bridge_request`, `log_event`, `back_pressed`, `pane_pointer`, `page_reply`), so a page left on the old origin is
  refused there; a new page-callable command has to do the same.
- Each switch adds one capability and nothing else: the bridge host, its background tasks and the vault
  are the ones the profile opened with. A load watchdog or reachability probe of the closed page does
  nothing once the source has moved on.
- A profile of the other stage keeps its vault in a file of its own per build (`secrets-<identifier>.bin`),
  since the vault key is in that build's keychain entry; a Studio of the other build would otherwise fail
  to decrypt the folder's own `secrets.bin` and reset it.
- An agent hub opens a profile of the other stage only through Studio, which hosts and lists it; an engine
  the hub spawns for such a folder runs with push off.
- A dev profile in a prod Studio signs in with a phone code and gets no push; its Claude registration still
  follows the build (`dou` or `dou-dev`).
- The restart from `shell.sock` is gone, so nothing sets `DOU_SHELL_RESTART` any more; a start that carries
  it (an older shell restarting into this one) still takes its lock with the 10-second wait.

## Alternatives

- **Restart the shell on a source change (as before).** Rejected: it closes every other profile in the
  window, so it cannot be used with the split view this is for.
- **A new process per source or per stage** (Open in a New Window). Rejected: a profile in another process
  cannot share the split view, and the person would manage windows instead of panes. It stays the fallback
  for macOS before 14.
- **Only the web follows the chosen stage; the engine stays on the build's.** Rejected: the dev web would
  then use prod accounts through the prod engine, which is not a dev check.
- **Keep a loopback source across restarts.** Rejected: whatever listens on that port at the next start
  would receive the profile's bridge and vault.
- **Let `profile_create` set any profile's source.** Rejected: it would bypass the `env` area that the
  person turns on per profile; a brand-new folder holds no account to protect.

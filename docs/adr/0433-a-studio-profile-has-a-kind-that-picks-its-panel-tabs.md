# ADR-0433: A Studio profile has a kind that picks its panel tabs

> Status: Accepted · Decided: 2026-12-17 · Scope: `apps/cli/src/profile/folders.ts` · `apps/cli/src/hub/hub.ts` ·
> `apps/desktop-studio/src-tauri/src/studio/kind.rs` · `apps/desktop-studio/src-tauri/src/studio/mini_app.rs` ·
> `apps/desktop-studio/src-tauri/src/handlers/subview.rs` · `apps/desktop-studio/ui/studio/` · Amends:
> [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md) (a profile's
> panel) and [ADR-0427](./0427-a-studio-profile-carries-its-own-stage-and-changes-its-web-source-in-place.md) decision 5
> (the New profile card)

## Context

DoU Studio profiles all looked the same: a DoU web in the pane and one set of panel tabs for checking that web
(Theme, App settings, Notifications, Environment, Network). A person building a mini-app used the same profile, opened
the mini-app with `--mini-app` or `shell.sock`, and had no panel for what a mini-app needs: the address and `params`
it opens with, its console and bridge traffic, and later its permissions, access keys, deploy and registration. Those
belong to a DoU account and cloud, so a mini-app still needs the profile's engine, vault and sign-in.

## Decision

1. **A profile has a kind: `dou-web` or `mini-app`.** It is the `kind` field of the folder's `profile.json`, beside
   `name`. A missing file, a missing field or an unknown value reads as `dou-web`, so every existing profile stays as
   it was, and a `dou-web` folder is written exactly as before (no `kind` field). `dou` keeps owning the file
   (ADR-0418): `dou profile create --kind <kind>` and the hub's `profile_create { kind }` write it, a rename keeps it,
   and clearing the name leaves `{"kind"}` behind instead of removing the file. The kind is set only at create time;
   there is no way to change it, because what piles up in the folder belongs to that kind. The shared fixture
   `profile-folders.json` lists raw files with their kind, and both the jest and the cargo tests read it.
2. **The kind picks the panel tabs, from one table in the shell.** `studio_profile` answers `kind` and `tabs`. A
   `dou-web` profile keeps its nine tabs. A `mini-app` profile shows Mini-app, Permissions, Keys, Deploy, Register,
   Screen, Logs, Agent and then Profiles (window-wide, so every kind has it), and hides Theme, App settings,
   Notifications, Environment and Network. The Studio state keeps its keys for hidden tabs; the panel just does not
   show them. Permissions, Keys, Deploy and Register say what they will hold and that they come later.
3. **A mini-app profile shows its mini-app on the stage.** The Mini-app tab
   (`studio_mini_app_open { source, params }`) takes a deployed `https` address or an `http://localhost` one, through
   the path `--mini-app` and `shell.sock` already use, so a localhost mini-app is trusted as a reviewed app and a
   page's own `OpenSubWebView` still cannot open one. Only a `mini-app` profile is served (`not_mini_app` otherwise).
   The address and the `params` are saved in `app.json` (`miniApp`, `miniParams`), so the next start opens the same
   mini-app with the same `params` once the window has loaded any page, reachable DoU web or not. The mini-app is a
   view of the main window placed where a DoU web profile's DoU web goes, so the Screen tab's device size and scale
   apply to it and the panel beside it holds the mini-app's tools. The profile's DoU web still runs, out of sight,
   for the sign-in and the account; a reload of it does not close the mini-app. A DoU web profile's mini-apps keep
   their own window. Viewing the mini-app inside the DoU mini-app tab is shown as a switch that is off and disabled.
4. **A mini-app opened from the shell reports its console and bridge traffic to the panel.** For a view opened that
   way (`dev`), the page gets a script that forwards `console.*`, `error` and `unhandledrejection` as a
   `StudioConsole` message, which the shell records and does not hand to the bridge. Every other message in either
   direction is recorded by type and outcome only (`ok` or the error code), never its data, so storage values and the
   user key do not reach the panel. The last 300 lines live in memory per profile and the Logs tab reads them by
   cursor (`studio_mini_app_log`).

## Consequences

- A mini-app developer gets a profile whose panel is about the mini-app; a DoU web developer sees nothing new apart
  from a Kind choice on the New profile card and a `mini-app` tag in the profile list.
- A Studio whose bundled `dou` predates the `--kind` option cannot make a mini-app profile: `dou` answers with its
  usage, and the shell also refuses a folder whose `profile.json` does not hold the kind it asked for, removing the
  new folder.
- Permissions, Keys, Deploy and Register are placeholders until the engine has the commands behind them.
- `127.0.0.1` is not opened as a mini-app address: the shell's local-mini-app rule names `localhost` only.

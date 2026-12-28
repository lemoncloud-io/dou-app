# ADR-0426: Agents drive Studio through per-profile page scripts, and a closed profile stays stopped

> Status: Accepted · Decided: 2026-12-15 · Amends: [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md) decision 5 (hidden views stay alive), [ADR-0416](./0416-one-mcp-hub-reaches-every-profile-and-studio-shows-them-side-by-side.md) decision 6 (the Studio tools) and its consequence "a running profile cannot be deleted" · Builds on: [ADR-0404](./0404-studio-controls-go-through-one-shell-state.md), [ADR-0418](./0418-the-dou-command-owns-profile-folders-engine-lifetimes-and-event-subscriptions.md) · Amended by: [ADR-0468](./0468-studio-agents-start-with-theme-app-settings-checkout-and-page-input-allowed.md) (the default in decision 4) · Scope: `apps/desktop-studio/`, `apps/cli/`

## Context

DoU Studio hosts several profiles in one window (ADR-0405), and the hub reaches every profile from one MCP registration (ADR-0416). In use with several agents at once:

- A profile opened in Studio cannot be closed. Hiding it from the split keeps its webviews, mini apps and engine running, and the hub reopens a profile whose engine it cannot reach, so a profile an agent or a person meant to put away comes back.
- A profile cannot be deleted while Studio hosts it, and Studio has no way to close it, so deleting one means quitting Studio.
- An agent can read a profile's page (screenshots) but cannot scroll, click or type in it. Driving the OS pointer would move the person's cursor, needs the Accessibility permission, works only on the window in front, and lets one agent act at a time.
- Two agents changing the split or the window at once overwrite each other with no sign that it happened.

## Decision

1. **Input goes into each profile's own webview as a DOM script.** Scrolling, clicking, typing and keys are dispatched by a script the shell evaluates in that profile's `main:<id>` webview, the same path the shell already uses to reload a page or apply Studio state. Each profile runs its own script, so agents acting in different profiles do not wait for each other, and no OS permission is needed.
2. **A page script answers through a `page_reply` command.** Like `pane_pointer`, it is accepted only from that profile's DoU webview on the web origin. Each request carries an id; a request with no reply within 5 s answers `page_timeout`.
3. **Window-wide changes compare a revision.** `profiles.list` returns a `rev`. A split, window placement or show request that passes `rev` is refused with `screen_changed` when the layout changed since; one without `rev` applies as today. A change made in the Studio window always applies.
4. **Agent input is a permission area of its own, `input`, off by default.** Typing into the composer and pressing Enter posts as the person, so the person turns it on in the Studio permission table, which says so. Reading the page's elements stays under `shot`.
5. **A closed profile is marked `stopped`.** `profiles.close { dir }` (hub tool `profile_close`, the tab's ×, the Profiles tab) closes the profile's DoU webview and mini-app windows, stops the engine Studio started for it, releases `shell.lock`, removes its `shell.sock` and writes the `stopped` file `dou stop` writes, so the hub does not start it again. The next pane fills from the next tab off screen. `profile_show`, `profile_start` or choosing the profile in Studio opens it again, and opening a profile in Studio removes the mark. The profile that started the process (Open at Login, the tray) closes only when Studio quits, and the only hosted profile is refused with a hint to quit. Studio deletes a profile by closing it first and then running `dou profile delete`.

## Alternatives

- **OS input events (CGEvent and its peers).** One cursor, so agents act one at a time; needs the Accessibility permission; works only on the window in front.
- **WebKit or WebView2 private input APIs.** A separate implementation per platform, and they break between OS versions.
- **Reply through each platform's evaluate-script completion callback.** Three platform-specific code paths for what one shell command does on all of them.
- **A time-limited lease on the window instead of a revision.** A crashed agent leaves the lease held and the person needs a way to break it.
- **Put input under the `screen` area.** `screen` is on by default; posting as the person must not be.
- **Reuse the `chat` area.** It is kept off with no methods; giving it input would change what an existing switch means.
- **Closing only hides the profile.** That is what reducing the split already does: the engine and memory stay, and nothing stops the hub from using it.
- **Close without the `stopped` mark.** The hub reopens any profile whose engine it cannot reach (ADR-0416), so the profile would come back on the next call to it.

## Consequences

- A profile can be put away and deleted without quitting Studio; agents and people use the same close path.
- After `profile_close` the hub answers calls to that profile with `engine_stopped` until it is shown or started again.
- An older Studio answers `profile_close` with `studio_outdated`.
- Decisions 1 to 4 ship with the agent input tools and the split changes; decision 5 ships first, with profile management in the Studio window.
- Conflict checking covers one Studio process; a profile opened in a new window is outside it.

# ADR-0424: The web app opens in DoU Studio, and a hook refuses the browser for it

> Status: Accepted · Decided: 2026-12-14 · Scope: `.claude/hooks/studio-not-browser-pane.cjs`,
> `.claude/hooks/modes.json`, `.claude/settings.json`, `scripts/install-claude-hooks.js`,
> `docs/config/skills/dou-verify/references/runtime-check.md` · Amends:
> [ADR-0369](./0369-agent-gates-start-in-observe-and-escalate-to-a-person.md) (decision 1, for this hook only)

## Context

`dou-verify`'s runtime check sends the web app to DoU Studio, the desktop shell that answers the bridge, because
a plain browser tab is not the app. The rule lived in a reference file that a session reads when it verifies.
A session that opened the web earlier, to reproduce a layout and capture it for a design, used the built-in
browser pane instead; the app's own guidance and its tool reminders point at that pane. The person had asked for
Studio twice before. Prose had not held, and nothing ran at the moment the browser was opened.

## Decision

1. **A PreToolUse hook, `studio-not-browser-pane`, refuses opening this repository's web app in a browser**:
   `preview_start` and `navigate` of the built-in browser and the Chrome extension, and those actions inside
   `browser_batch`. The web app is an `apps/web` dev server of this repository: a launch config whose command
   serves it, or a loopback or LAN URL whose listening process runs there. A folder outside this repository's git
   common directory never counts, so another project's `apps/web` passes. The refusal names the installed Studio,
   the prod `DoU Studio.app` before `DoU Studio Dev.app`, and the runtime-check procedure: start that installed
   app with `--app` and make a profile in it, rather than building Studio.
2. **It passes when no DoU Studio is installed**, so a machine without Studio keeps the browser fallback that
   `runtime-check.md` describes.
3. **It starts in `enforce`**, an exception to ADR-0369 decision 1: the person's request is explicit, and an
   `observe` hook would have let the same session through with a note it had already been given in prose.
4. **The escape hatch is ADR-0369's**: after two refusals in a row in a session the third identical call passes
   and is logged as an override. The refusal tells the agent to ask the person in chat first, so the override log
   is where a wrong refusal shows up.
5. **Out of scope**: the deployed web (the dev and prod hosts), the admin and landing apps, and the virtual shell
   (`yarn local`), which `dou-verify` sanctions for scripted bridge checks.

## Alternatives

- **Start in `observe`, per ADR-0369.** Would measure false positives first, but the session that prompted this
  already had the rule in writing; a note would not have stopped it.
- **A line in AGENTS.md.** Costs instruction budget and is the same prose that did not hold.
- **No escape hatch.** A wrong refusal would block a session until someone edits `modes.json`; a logged override
  keeps work moving and leaves a review item.
- **Block every localhost URL.** Simpler, but refuses the admin, landing and unrelated projects that belong in a
  browser.

## Consequences

- Reproductions and design captures of the web go through Studio, which needs a running dev server and a
  `--app` start; the keyboard and safe area still go to the simulator.
- Each browser call to a loopback URL costs a few `lsof`/`ps` runs (two-second timeouts).
- The hook lists only what it can recognise: a web server started some other way, or opened by a URL the hook
  cannot map to a process, passes.

# ADR-0445: Worktrees share the main checkout and heavy builds queue for machine-wide slots

> Status: Accepted · Decided: 2026-12-21 · Implemented: `chore/dev-footprint`
> · Scope: `scripts/worktree-setup.js`, `scripts/worktree-gc.js`, `scripts/heavy-slot.js`, `scripts/footprint.js`,
> `.watchmanconfig`, root `package.json` mobile scripts, `apps/desktop-studio/project.json`,
> `.claude/hooks/worktree-session-start.cjs`

## Context

Work on this repository runs as many agent sessions at once, each in its own git worktree under
`.claude/worktrees/`. Every worktree installed its own `node_modules` (2–6 GB), built its own
desktop-studio Rust target (4–7 GB), grew its own `.nx` cache and started its own Nx daemon with
plugin workers (about 1 GB). Nothing removed a worktree once its pull request merged. Watchman, started
for the main checkout, crawled every worktree under it.

One development machine (36 GB memory, 14 cores) measured on 2026-12-21: 24 linked worktrees taking
95 GB, half of them for pull requests already merged; 7 Nx daemons and 64 plugin workers taking 4.1 GB;
Watchman at 1.5 GB and 39% CPU; 8.7 GB of a 10 GB swap in use; a 15-minute load average of 22, and a
1-minute peak of 119 while sessions built at the same time.

## Decision

**A worktree shares what the main checkout already has, a finished worktree is removed on request, and
native and Rust builds queue for a fixed number of machine-wide slots.**

- `yarn worktree:setup` clones the main checkout's `node_modules` with `cp -c` (APFS copy-on-write)
  when the worktree has none, then checks it against `yarn.lock` and installs the difference as before.
  It never links `node_modules`: a linked copy breaks the iOS build ("Multiple commands produce").
- `yarn worktree:setup` writes `NX_DAEMON=false` to the worktree's `.env.local`, which Nx reads before it
  decides on the daemon and git ignores. The main checkout keeps its daemon.
- `.watchmanconfig` ignores `.claude`, so watching the main checkout does not crawl the worktrees.
  Watchman roots a watch at the nearest directory that holds a `.watchmanconfig`, so every worktree needs
  its own copy: without one, a watch started inside the worktree roots at the main checkout and the
  ignore hides every file of the worktree. `yarn worktree:setup` writes the copy when it is missing and
  adds `/.watchmanconfig` to the shared `info/exclude`, and `yarn worktree:setup --all` brings every
  existing worktree in line: it writes the copy and `NX_DAEMON=false` and stops the worktree's Nx daemon.
- The desktop app makes a session's worktree with `git worktree add` and runs no repository script, so a
  worktree can start without `yarn worktree:setup`. A SessionStart hook, `worktree-session-start`, closes
  that gap: in a linked worktree it writes `NX_DAEMON=false` and the `.watchmanconfig` copy when they are
  missing and stops the worktree's Nx daemon. It does not clone `node_modules` or link local env files,
  which take longer than a session start should; it tells the session to run `yarn worktree:setup` for those.
- `yarn worktree:gc` previews by default and removes only with `--apply`. A worktree goes when its
  branch's pull request merged or closed, it has no uncommitted change, it holds no commit that neither
  a remote nor the pull request has, and no other worktree links into it. A detached worktree goes only
  when it is stale and `--include-detached` is given. Removal stops the worktree's Nx daemon, deletes the
  Xcode DerivedData built from it and runs `git worktree remove` without `--force`.
- `scripts/heavy-slot.js` wraps `rust-build`, `rust-test`, the Clippy step of `rust-lint` and the root
  scripts that call `nx run-ios`, `nx run-android` or `nx pod-install`. It takes one of
  `DOU_HEAVY_SLOTS` (default 3) slots under `~/.cache/dou-app/heavy-slots`, waits up to
  `DOU_HEAVY_WAIT_MIN` (default 20) minutes and exits 75 when none frees up. A slot whose process is gone
  is taken over. `DOU_HEAVY_SLOTS=0` and `CI=true` run without a slot.
- With `--cargo-target` the wrapper points `CARGO_TARGET_DIR` at the main checkout's
  `apps/desktop-studio/target` unless it is already set. `dev` (`cargo tauri dev`) keeps its own target:
  the app it runs must be the worktree's own build.
- `yarn harness:footprint` prints the disk, memory and CPU these take, and `--json` / `--out` keep a
  record to compare before and after.

## Consequences

- A new worktree adds almost no disk for `node_modules`; `du` still counts the clone in full, so disk is
  judged by the volume's free space.
- Switching the shared Rust target between two branches rebuilds only the app crates (about 15 s in a
  measurement); two builds at once queue on Cargo's own lock.
- Long-running processes — Metro, the web dev servers, `cargo tauri dev` — take no slot, so their memory
  and CPU stay outside the cap. Calling `npx nx run-ios mobile` directly skips the queue.
- Worktrees made before this change keep their own `node_modules`, target and daemon until they are
  removed or set up again. Watchman keeps the watches it already has until it restarts, so it is restarted
  only after `yarn worktree:setup --all` and while no Metro is running.

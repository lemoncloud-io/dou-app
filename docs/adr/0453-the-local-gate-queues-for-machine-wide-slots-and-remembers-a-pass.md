# ADR-0453: The local gate queues for machine-wide slots and remembers a pass

> Status: Accepted · Decided: 2026-12-23 · Implemented: `chore/local-gate-load`
> · Scope: `scripts/gate.js`, `.claude/hooks/gate-before-commit.cjs`, `scripts/install-claude-hooks.js`,
> `.claude/settings.json` (hook timeout), `nx.json`, `scripts/worktree-setup.js`
> · Builds on: [ADR-0445](./0445-worktrees-share-the-main-checkout-and-heavy-builds-queue-for-machine-wide-slots.md) (heavy-build slots),
> [ADR-0369](./0369-agent-gates-start-in-observe-and-escalate-to-a-person.md) (the commit hook)

## Context

Several agent sessions work on one machine, each in its own worktree, and each runs `yarn gate` while it
verifies and again on every commit. The heavy-build slots of ADR-0445 cover native and Rust builds only.

Measured on a 14-core, 36 GB machine on 2026-12-23:

- The one-minute load average was 112. Up to 7 gates had run at once, and at least two overlapped for about
  80% of the time any gate ran.
- A `run-many` gate took a median of 7.0 minutes with about two gates running and 17.4 with four or more.
- Six Jest projects cost 106–127 s of CPU with Nx's default of 3 tasks and uncapped workers, and 54–60 s with
  2 tasks and 4 workers. The capped run was no slower alone and a third faster with two side by side.
- In about a month the commit hook let 31 commit attempts through unchecked because the gate hit its
  25-minute limit.
- `NX_DAEMON=false` in a worktree's `.env.local` is read by the `nx` command only. `npx vite` and
  `yarn ratchet:check` call the Nx API directly and started a daemon in worktrees that had it.

## Decision

**At most two gates run at once on a machine, each with capped parallelism, and a commit does not repeat a
gate that already passed on exactly the same code.**

- **Slots.** `yarn gate` takes one of `DOU_GATE_SLOTS` (default 2) slots under `~/.cache/dou-app/gate-slots`
  for its whole run, `--only` included, waits up to `DOU_GATE_WAIT_MIN` (default 20) minutes, says every
  30 seconds who holds them, and exits 75 when none frees up. The lock is `acquire` from `heavy-slot.js`; the
  folder is a separate one, so a gate step that takes a heavy-build slot cannot wait for its own gate.
  `DOU_GATE_SLOTS=0`, `CI=true` and `gate.js scope` take no slot.
- **Caps.** The gate runs Nx with `NX_PARALLEL=2`, unless it is already set, and passes `--maxWorkers=4` to
  the `test` targets and to the script tests.
- **A remembered pass.** A gate that ran every step and passed writes a fingerprint to `dou-gate/` in the git
  common directory, shared by the worktrees and dropped after 14 days. It covers the content and mode of every
  file git does not ignore (`yarn.lock` included), which of them git tracks, the installed packages
  (`node_modules/.yarn-integrity`), the merge base, the Nx scope, the Node version and the platform. The list of
  tracked files is there because the doc and language checks read those only.
- **When a pass is not remembered.** The code is read before and after the run. If any file but a baseline
  the gate lowered itself differs or was written in between, even when put back, or the code cannot be read in full (a file marked assume-unchanged, a
  nested repository, no install record), nothing is written.
- **The commit hook** asks `gate.js passed` first and skips the gate only on a match; any other answer runs
  it. `yarn gate` run by hand never skips.
- **The repository's Node.** The hook runs the pass check, the gate and the install check on the version in the
  worktree's `.nvmrc`. Hooks inherit the `PATH` of the app that started them, which held Node 18 where `.nvmrc`
  asks for 22: checks failed on the version alone, the install check failed too, and the commit was let
  through as an install mismatch. When the `node` on `PATH` differs, the hook puts the copy nvm already has first on
  the `PATH` of what it runs; it installs nothing. Without that copy the gate is not run, and the commit
  passes with a note naming both versions.
- **Two limits instead of one.** The hook gives the gate 20 minutes to get a slot and 25 minutes to run,
  counted from the slot (`DOU_GATE_RUN_MIN`); at that limit the gate stops the step's whole process group before
  it frees the slot. The hook's own timeout is 50 minutes. Without a slot the commit is
  blocked and the message names the worktrees holding the slots and since when. That block has its own log,
  `gate-slot.jsonl`, and its own count for the `DOU_HOOK_REASON` escape. A gate that hits the run limit still
  passes with a note, as before, and so does a `wip` commit.
- **Daemon.** `nx.json` sets `useDaemonProcess: false`, so a daemon starts only where `NX_DAEMON=true` is set.
  `yarn worktree:setup` writes that line to the main checkout's `.env.local` when it has no `NX_DAEMON` line,
  and leaves it out of the copy a worktree gets.

## Consequences

- With both slots taken a commit can wait 20 minutes and then be refused. Letting it through was rejected:
  that is how the 31 attempts went unchecked.
- A new or deleted file that is staged only after the gate makes the hook run the gate again. Staging before
  the gate avoids it.
- The Node version is compared in full, so a gate run by hand is reused only when the shell is on the version in
  `.nvmrc` too. `nvm use` before the gate gets there.
- The gate reads the working tree, not the index, so a partial commit is judged by the working tree, remembered
  or not. That was so before.
- When the gate lowers a baseline, the baseline becomes part of the change and widens the scope to every
  project, so the commit runs the gate once more.
- Ignored files other than the install record are not part of the fingerprint: local env files and build
  output. CI runs without them, so the steps are expected not to depend on them.
- A slot is freed when its process is gone. If the system gave that process id to another long-lived process, the
  slot stays taken until its folder is deleted; the message names the id.
- Commands that run Nx, Jest or Vite without `yarn gate` take no slot.
- The main checkout loses its daemon until `yarn worktree:setup` runs from a worktree once, and there only the `nx`
  command gets it back.
- The new hook timeout reaches desktop sessions only after `yarn hooks:install`. Until then the hook is cut at
  30 minutes, wait included, and a commit cut there goes through unchecked.

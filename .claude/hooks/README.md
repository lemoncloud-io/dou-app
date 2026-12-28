# Agent hooks

Claude Code hooks that turn `dou-ship` and `dou-verify` steps into checks. Why they exist and how a hook moves
from `observe` to `enforce`: [ADR-0369](../../docs/adr/0369-agent-gates-start-in-observe-and-escalate-to-a-person.md).

| Hook                     | Event                                                       | Would block                                                     |
| ------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------- |
| `lint-edited-file.cjs`   | PostToolUse `Edit\|Write\|MultiEdit`                        | an edited source file with ESLint errors                        |
| `gate-before-commit.cjs` | PreToolUse `Bash`                                           | a `git commit` whose `yarn gate` fails, or gets no gate slot within 20 minutes (`gate-slot`); a missing `Verified-by:` trailer is its own check, `verified-by-trailer` |
| `check-escalation.cjs`   | PreToolUse, PostToolUse, PostToolUseFailure `Bash`; prompts | the same check failing a third time in a row                    |
| `verify-before-stop.cjs` | Stop                                                        | a turn that changed source and produced no verify report        |
| `studio-not-browser-pane.cjs` | PreToolUse browser `preview_start`, `navigate`, `browser_batch` | opening this repo's web (`apps/web` dev server) in a browser tab while DoU Studio is installed |
| `worktree-session-start.cjs` | SessionStart | nothing; in a linked worktree it writes `NX_DAEMON=false` and `.watchmanconfig` when missing ([ADR-0445](../../docs/adr/0445-worktrees-share-the-main-checkout-and-heavy-builds-queue-for-machine-wide-slots.md)) |

`studio-not-browser-pane` starts in `enforce`, an exception recorded in
[ADR-0424](../../docs/adr/0424-the-web-app-opens-in-dou-studio-and-a-hook-refuses-the-browser.md).

Modes live in `modes.json`. Records go to `dou-hooks/` in the git common directory (shared by every worktree,
never committed); `DOU_HOOK_LOG_DIR` and `DOU_HOOK_MODES` point them elsewhere for tests, and `DOU_STUDIO_APPS_DIR` the folder
`studio-not-browser-pane` looks in for an installed Studio.

## How the commit hook runs the gate

At most two gates run at once on a machine
([ADR-0453](../../docs/adr/0453-the-local-gate-queues-for-machine-wide-slots-and-remembers-a-pass.md)), so a
commit may wait. The hook runs everything below on the Node version in the worktree's `.nvmrc`: when `PATH` has
another one it uses the copy in `$NVM_DIR` (or `~/.nvm`), and when nvm does not have it the gate is not run, the
commit passes and `could-not-run` names both versions. In order:

1. `node scripts/gate.js passed` — a full `yarn gate` already passed on exactly this working tree: the commit goes on and
   `reused` is logged. Stage new and deleted files before that gate; staging them later counts as a change.
2. Up to 20 minutes for a slot. Without one the commit is blocked, the message names the worktrees holding the
   slots, and the block goes to `gate-slot.jsonl`, apart from gate failures. It follows the mode of
   `gate-before-commit` and has its own count for `DOU_HOOK_REASON`.
3. Up to 25 minutes to run, counted from the slot. A gate stopped there is logged as `could-not-run` and the
   commit passes with a note, and so does one killed from outside before any step had failed.

A gate that fails blocks the commit, unless `node_modules` does not hold the packages `yarn.lock` names; then the
failure may be the install, and the commit passes with a note. The hook compares the two files itself
(`nodeModulesDrift` in `scripts/worktree-setup.js`). `yarn check --integrity` is not used: it also fails when a
workspace package was added or moved since the install, which most worktrees are.

The hook's own timeout is 50 minutes: Claude Code lets the command through when a hook times out, so it has to
stay above the two limits together. Desktop sessions read it from the main checkout's settings, so run
`yarn hooks:install` after it changes; with an older, shorter timeout a long wait lets a commit through unchecked. `DOU_GATE_SLOTS` changes the number of slots and 0 turns them off. A `wip`
commit passes whether the gate failed or got no slot.

## Which checkout runs them

The desktop app starts every session, worktrees included, with `--project-config-root` set to the main
checkout. Claude Code then reads `.claude/settings*.json` from the main checkout, runs hooks with that
directory as their working directory and as `CLAUDE_PROJECT_DIR`, and ignores the worktree's own settings.
The main checkout is often on a release branch that predates a hook, so a command naming
`$CLAUDE_PROJECT_DIR/.claude/hooks/…` either finds nothing or runs another branch's copy.

So each command in `.claude/settings.json` is a small dispatcher: it reads the session's `cwd` from the hook
input, runs `.claude/hooks/<name>.cjs` from that checkout with `CLAUDE_PROJECT_DIR` set to it, passes the exit
code through, and exits 0 when the checkout has no such hook. The commands are generated by
`scripts/install-claude-hooks.js`; a test fails when `settings.json` drifts from it.

`yarn hooks:install` copies the same `hooks` block into the main checkout's `.claude/settings.local.json`,
which no branch tracks, so the hooks stay on whichever branch the main checkout is on. It also adds the
`permissions.deny` and `permissions.ask` rules of `settings.json` to the ones already there, without removing any
([ADR-0439](../../docs/adr/0439-irreversible-commands-are-denied-and-releases-ask-first.md)), so a rule dropped from
`settings.json` stays in a local file until it is deleted by hand. The local file also holds each
developer's own permissions with home-directory paths, so `check:internal-paths` fails if it, `.claude/launch.json`
or a `.DS_Store` is ever tracked. Run it once per clone
and again after the hook list or the permission rules in `settings.json` change. When the main checkout's branch
also has `settings.json`, Claude Code sees identical commands and runs each once.

The same root applies to `.claude/skills/` and `.claude/agents/`: desktop sessions see the main checkout's.

# ADR-0439: Irreversible commands are denied, and force pushes, merges and releases ask first

> Status: Accepted · Decided: 2026-12-21
> · Scope: `.claude/settings.json` · `scripts/install-claude-hooks.js` · `.claude/hooks/README.md`
> · Builds on: [ADR-0369](./0369-agent-gates-start-in-observe-and-escalate-to-a-person.md)

## Context

The agent hooks check what an agent produces (a failing gate, a missing verification report). Nothing stopped
a command whose damage cannot be undone. `.claude/settings.json` carried no permission rules, and the local
settings files carried none either. An agent has already run a history-resetting git command in the main
checkout, the folder releases are built from, because a relative `cd` from an earlier command carried over.
Deploys and tag pushes are the person's to time, which `dou-deploy` asks for in prose only.

Desktop sessions read settings from the main checkout, whose branch is often a release branch that predates a
rule committed to `develop`, so a rule in `settings.json` alone may not reach them.

## Decision

1. **Deny what cannot be undone and is never an agent's call**: `git reset --hard`, `git clean` with force,
   `git stash drop` and `clear`, and reading the stage `.env` files. `.env.example` stays readable: the env checks and the docs read it.
2. **Ask before what is sometimes right but needs the person's yes**: force pushes (an agent rebasing its own
   PR branch may need one), discarding working-tree changes (`git checkout -- …`, `git checkout .`,
   `git restore …`), deleting a remote branch or tag (`--delete`, `-d`, `<remote> :<ref>`: `dou-deploy` resets a
   release tag that started no run this way), merging a PR, dispatching a workflow, every `*:deploy:*` script and `mobile:release`,
   `scripts/deploy-*`, pushing release tags (`*-dev-v*`, `*-prod-v*`, `mobile-v*`, `--tags`, `refs/tags/`), and
   publishing the plugin.
3. **The rules travel with `yarn hooks:install`.** It adds the `deny` and `ask` lists of `settings.json` to the
   main checkout's `settings.local.json`, keeping every rule already there, so they apply whatever branch the
   main checkout is on.

## Alternatives

- **Turn on Claude Code's sandbox.** It confines every command, which is broader protection, but device builds,
  simulators, emulators and DoU Studio all run outside the project folder, and verification here depends on
  them.
- **A PreToolUse hook instead of permission rules.** A hook could parse `git -C <dir> reset --hard` and other
  forms that a prefix rule misses, but it would start in `observe` (ADR-0369) and protect nothing until
  promoted. The rules take effect at once; a hook can be added beside them for the forms they miss.
- **Deny force pushes outright.** Safer for `develop`, but an agent rebasing its own branch then has to hand the
  push to the person every time; asking keeps the person in the loop at the same cost.
- **Lock the hook and settings files against edits.** Agents legitimately add hooks and lower ratchet
  baselines, and CI already judges ratchets from `develop`'s own scripts, so a PR cannot weaken its own bar.

## Consequences

- Rules match the start of a command, so a rewritten form (`git -C <dir> reset --hard`, a script that runs the
  command) passes. They narrow the common mistakes; they are not a sandbox.
- A rule removed from `settings.json` stays in each local file until deleted there by hand.
- `git restore --staged` asks too: the rule cannot tell it apart from a restore that discards changes.

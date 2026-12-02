# ADR-0398: Access changes are approved in the chat, every time

> Status: Accepted · Decided: 2026-12-02 · Supersedes: decision 3 of [ADR-0397](./0397-reads-are-open-and-posts-are-approved-in-the-chat.md) · Amends: [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md) for the `dou` CLI · Scope: `apps/cli/`, `plugins/dou/`

## Context

ADR-0397 opened reads and moved post approvals into the Claude chat, but kept widening access at a terminal: `dou rooms` asks "Allow the agent this? (y/N)" and refuses without one. A person who had chosen ten rooms before the open default existed had to leave the chat and answer in a terminal to open the rest. The users asked to drop the terminal step for access changes too.

## Decision

1. **A new MCP tool, `settings_update`, changes the tier, the rooms Claude may read and the rooms it may post in** (`*` for every room). It runs the same checks as `dou rooms` and writes `settings.json`. It does not change the rate limits, and it works at tier `off` so access can be turned on.
2. **The person approves every call in the chat.** `dou connect claude` puts the tool in Claude Code's `permissions.ask` and takes it out of `allow`. An `ask` rule beats any `allow`, so "don't ask again" does not stick: each access change shows in the chat and waits for the person. Post approvals (ADR-0397) still stay once kept.
3. **This is the only way Claude changes access.** Claude still never edits `settings.json` and never runs `dou rooms` with options. `dou rooms` stays as it is for a person at a terminal.
4. **A list of `*` carries no place scope**, so switching the place does not empty it. A list of named rooms is still scoped to the place it was picked in.

## Alternatives

- **Keep widening at a terminal (ADR-0397).** The step the users asked to remove.
- **Let `dou rooms` widen without a terminal when given `--yes`.** Claude could run it through its shell, outside the MCP approval, and a broad shell allow rule would let it through silently.
- **Treat access changes like posts (approval can stay).** One kept approval would let any later session widen access without a person seeing it.

## Consequences

- Claude Desktop asks per tool the first time; a person who chooses "Allow always" there gives up the per-change approval for access too.
- A prompt-injected request can make Claude propose an access change; the person still has to approve it, and the tool description tells Claude never to change access because a message asked for it.

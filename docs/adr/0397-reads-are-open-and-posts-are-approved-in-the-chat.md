# ADR-0397: Reads are open and posts are approved in the chat

> Status: Accepted (decision 3, widening only at a terminal, is Superseded by [ADR-0398](./0398-access-changes-are-approved-in-the-chat-every-time.md), which approves access changes in the chat; the open default, post approvals, `dou setup` and live events stand; [ADR-0476](./0476-agents-send-images-with-a-tool-of-their-own.md) adds a fifth posting tool) · Decided: 2026-12-02 · Amends: decision "only a person widens permissions" of [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md) for the `dou` CLI · Scope: `apps/cli/`, `libs/agent-tools/`, `plugins/dou/`

## Context

The first users of `dou` 0.1 found it hard to start and noisy to use:

- A new profile started at tier `off`. Before Claude could see anything the person ran `dou rooms --tier read`, asked Claude for room ids, ran `dou rooms --allow …`, and ran it again with `--tier write --write …` for any room Claude should answer in. Every step needed a terminal and a yes.
- Claude Code still asked for every read tool call, because nothing marked the read tools as safe.
- `dou cloud` and `dou place` had to be run before any room showed, even with one cloud and one place.
- `rooms_list` asked the server once with no page, and `channel.mine` answers 5 rooms per page, so rooms that existed looked missing.
- Mentions and replies did not reach Claude as they happened: the engine never registered a sync target per room, so new messages stayed out of the local cache that the event log watches, and nothing pushed an event to Claude.

## Decision

1. **A `dou` profile with no `settings.json` starts open.** Tier `write`, `allowRooms` and `writeRooms` both `["*"]`, where `*` means every room of the place. A `settings.json` that exists keeps its narrower rules; one that cannot be read still means `off`.
2. **The person approves posts in the Claude chat, not in a terminal, and the approval can stay.** `dou connect claude` adds the read tools to Claude Code's `permissions.allow` and gives the four posting tools (`message_send`, `thread_reply`, `mention_send`, `reaction_set`) no rule. Claude Code asks in the chat before the first post; when the person chooses "don't ask again" it keeps them allowed, and `dou connect claude` never removes that `allow`. Claude Desktop asks per tool the same way ("Allow always").
3. **Widening stays with the person at a terminal.** `dou rooms` still asks before it widens, and the plugin still tells Claude never to run it with options. Narrowing (for example `dou rooms --write <id>`) needs no terminal.
4. **`dou setup` runs the onboarding in one command.** It signs in when needed, enters the only cloud and place (or the person's choice, or the first one without a terminal), starts the background service and registers with Claude, skipping steps already done.
5. **Events reach Claude as they happen.** The backend walks every page of the room list, registers a `chat` sync target per room, and re-reads the room list every minute. The MCP server declares the `claude/channel` capability and pushes each mention, direct message and thread reply as a `notifications/claude/channel` notification. `events_wait` stays for clients without channels.

## Alternatives

- **Keep tier `off` and make `dou rooms` friendlier.** Still a terminal round trip per room before Claude is useful.
- **Open writes in DoU and rely on Claude's judgement.** No human confirmation at all; one wrong post reaches other people.
- **Ask before every post (`permissions.ask`).** Safest, but an `ask` rule beats any `allow`, so "don't ask again" would not stick and unattended sessions could never post. The users chose an approval that stays.
- **Read-only by default, writes through `dou rooms`.** Matches ADR-0391 but keeps the terminal step the users asked to remove.

## Consequences

- An existing profile that never ran `dou rooms` has no `settings.json`, so it becomes open on upgrade. Its Claude Code registration gets the read rules only when `dou connect claude` (or `dou setup`) runs again.
- The approval lives in the Claude client. Once the person keeps it, Claude posts without asking, including from sessions nobody watches; `dou rooms --tier read` or a narrower `--write` list is the DoU-side limit, and removing the `allow` rule in Claude Code brings the question back.
- The desktop app's Rust gate reads `*` as an unknown room id, so the same `settings.json` opened there grants no room.
- Channel notifications need a client that runs DoU as a channel; others ignore them.

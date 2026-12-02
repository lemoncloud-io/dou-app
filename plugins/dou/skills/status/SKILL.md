---
name: status
description: Explain in plain words whether DoU is connected to Claude on this computer — signed in, running in the background, registered with Claude, and which rooms Claude may use. Use when the person asks about DoU's status or whether DoU is working, for example "DoU status", "두유 상태 알려줘" or "dou 연결됐어?".
---

# DoU status

Run `dou status --json` (if `dou` is not found, see the `connect` skill of this plugin, step 1). If you have no shell, or your shell runs in a sandbox rather than on the person's own computer (Claude Desktop chat, claude.ai, Cowork), ask the person to run it in Terminal and paste the output.

It prints one JSON line. Explain it in short, plain sentences, in the person's language, without field names or JSON:

| Field                | Means                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stage`, `profile`   | which DoU (`prod` is the normal one, `dev` the test service) and the folder that holds this computer's sign-in. Mention only when it is not `prod`                                                                                                                                                                              |
| `signedIn`, `userId` | whether this computer is signed in to DoU                                                                                                                                                                                                                                                                                       |
| `place`, `server`    | the cloud and place DoU is in; `cloudId` null and `server` `relay` mean the default service                                                                                                                                                                                                                                     |
| `service`            | `true`: DoU runs as a background service; `false`: no background service (`dou start` adds one), so Claude reaches DoU only while `dou serve` runs in a terminal; `null`: not known on this system                                                                                                                              |
| `agent.tier`         | what Claude may do: `off` nothing; `read` see the room list (names, members, unread counts) and read messages only in the chosen rooms; `write` or `full` also send messages in the rooms chosen for writing                                                                                                                    |
| `agent.readRooms`    | how many rooms Claude may read; `all` means every room                                                                                                                                                                                                                                                                          |
| `agent.writeRooms`   | how many rooms Claude may send messages to (each post still waits for the person's approval in the chat); `all` means every room                                                                                                                                                                                                |
| `claude`             | where DoU is registered for this profile: `claude-code:<name>` (Claude Code, this user), `claude-code-project:<name>` (one project), `claude-desktop:<name>` (Claude Desktop). Empty means not connected from this profile; a person who connected through the DoU app has its registration under the app's own profile instead |

End with the one next step that matters most, if any:

- not signed in, not running or not registered: offer the `connect` skill (it runs `dou setup`);
- tier `off` or no rooms: the person runs `dou rooms --tier write --allow '*' --write '*'` in their own terminal to go
  back to the default, or names the rooms instead of `*` (it asks them to confirm). Never widen the rooms or the tier
  yourself.

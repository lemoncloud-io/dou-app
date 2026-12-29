# Permissions

Every tool call passes `authorize` before it reaches the backend. A refusal throws an `AgentToolError` with a code and
never calls the backend.

`settings.json` has the shape of the Rust `dou-control` settings, for example `{ "tier": "read", "allowRooms": [],
"rateLimit": { "perMinute": 10, "perHour": 100 } }`. `parseSettings` defaults to tier `off`: a file with no `tier`
gives `off`, as the desktop app's Studio Agent tab reads it. The `dou` CLI starts a profile that has no `settings.json` from
`openSettings()` instead ([ADR-0397](../../../../../docs/adr/0397-reads-are-open-and-posts-are-approved-in-the-chat.md)):
tier `write`, `allowRooms` and `writeRooms` both `["*"]`. The person approves posts in the Claude chat: Claude Code asks
before the first post, and the person's "don't ask again" keeps the approval.

| Tier            | Reads                                       | Writes                                                                                                             |
| --------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `off`           | refused with `tier_off`                     | refused with `tier_off`                                                                                            |
| `read`          | allowed; room content only for `allowRooms` | refused with `tier_read_only`                                                                                      |
| `write`, `full` | allowed; room content only for `allowRooms` | allowed in `allowRooms` only, else `room_not_allowed`; when `writeRooms` is set, only there, else `room_read_only` |

- `*` in `allowRooms` or `writeRooms` stands for every room of the place (`ALL_ROOMS`). The Rust gate treats it as an
  unknown room id, so the desktop app reads it as no room.
- Broken settings give `off`; an unknown tier gives `off`.
- `writeRooms` (optional) is the subset of `allowRooms` a write may go to; a file without it writes to every allowed
  room, as before. `allowsWrite` answers it, and `rooms_list` reports `writable` with it.
- `pushRooms` (optional, default none) names the rooms whose every message is also pushed to Claude as a channel
  notification. It grants nothing: `pushesRoom` is true only at a tier other than `off` and for a room also on
  `allowRooms`, and `scopedSettings` empties it with the other lists. Adding a room is not a widening.
- `scope` (optional, `{ cloudId, siteId }`) records the place the rooms were picked in. Room ids belong to a cloud, so
  `scopedSettings(settings, place)` empties the room lists when the session sits elsewhere; the caller passes the
  session's place (`apps/cli` does, from `readSession`).
- Writes spend the rate budget (`rate_limited` past `perMinute` or `perHour`); a write refused for its tier or room
  spends nothing. Reads have a fixed higher budget.
- `message_send`, `thread_reply` and `mention_send` send the text exactly as given; they add no marker. `image_send`
  adds none either, but the chat trims the spaces around the text of an image message.
- `image_send` opens a file only after the gate allowed the write.

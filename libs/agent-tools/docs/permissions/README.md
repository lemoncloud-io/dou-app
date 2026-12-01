# Permissions

Every tool call passes `authorize` before it reaches the backend. A refusal throws an `AgentToolError` with a code and
never calls the backend.

`settings.json` has the shape of the Rust `dou-control` settings, for example `{ "tier": "read", "allowRooms": [],
"rateLimit": { "perMinute": 10, "perHour": 100 } }`. The default tier is `off`: a missing file, or a file with no
`tier`, gives `off`, as the desktop Agent window reads it, so an agent reads nothing until the owner picks a tier.

| Tier            | Reads                                       | Writes                                                                                                             |
| --------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `off`           | refused with `tier_off`                     | refused with `tier_off`                                                                                            |
| `read`          | allowed; room content only for `allowRooms` | refused with `tier_read_only`                                                                                      |
| `write`, `full` | allowed; room content only for `allowRooms` | allowed in `allowRooms` only, else `room_not_allowed`; when `writeRooms` is set, only there, else `room_read_only` |

- Missing or broken settings give the default; an unknown tier gives `off`.
- `writeRooms` (optional) is the subset of `allowRooms` a write may go to; a file without it writes to every allowed
  room, as before. `allowsWrite` answers it, and `rooms_list` reports `writable` with it.
- `scope` (optional, `{ cloudId, siteId }`) records the place the rooms were picked in. Room ids belong to a cloud, so
  `scopedSettings(settings, place)` empties both room lists when the session sits elsewhere; the caller passes the
  session's place (`apps/cli` does, from `readSession`).
- Writes spend the rate budget (`rate_limited` past `perMinute` or `perHour`); a write refused for its tier or room
  spends nothing. Reads have a fixed higher budget.
- `message_send`, `thread_reply` and `mention_send` put `[AI] ` in front of the text exactly once, so readers can tell
  an agent sent it.

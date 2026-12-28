# ADR-0464: The work email is read on its own and never from my cached row

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/profile-work-email`
> · Scope: `UserRepository` (`libs/core/data/repositories`), `useMyWorkEmail` (`libs/runtime/react`),
> the profile screens of `apps/web` and `apps/desktop-web`

## Context

A person can register a work email that people in their rooms see. The server keeps it in the same
`email` field of a user that has always carried the **sign-up** email, and which of the two an answer
holds depends on the action:

| Action                                    | `email` is                              |
| ----------------------------------------- | --------------------------------------- |
| `user.profile`, `user.update`             | my sign-up email                        |
| `user.get-profile`, `user.update-profile` | my work email                           |
| `channel.list-user`, `channel.sync-users` | each member's work email, mine included |

`user.profile` and `user.update` answers were written to the user cache, and a cache write merges
over the row already there. So a device may hold my sign-up email in my own row, and would keep it
after the writes stop. A screen that read "the user's email" from the cache could present the
address I sign in with as the one everybody sees.

## Decision

- **My work email comes from `user.get-profile` only.** `UserRepository.getMyWorkEmail` and
  `updateMyWorkEmail` answer it and touch no cache; `runtime.data.useMyWorkEmail` keeps it per cloud
  and account for as long as a screen uses it.
- **No screen shows an email from my own cached row.** A member's work email is read from the cache,
  and only when the member is not me.
- **A member answer without `email` empties the cached one.** Rows are merged into the cache, so a field
  left out after a delete would keep the old address on screen.
- **The account answers and the session seed (`useSeedMyUserCache`) no longer write `email` to the user
  cache.** The returned value is unchanged.
- **A save is judged by the address the server answers with.** A cloud on an older server drops the
  field without an error, so an answer without the sent address is a failed save. An answer without
  the field after a delete is a success.
- **A server or an installed app without the action hides the feature**: a 403 or
  `RUNTIME_NOT_AVAILABLE` is the state `unavailable`, which screens draw as nothing.
- **Mini apps may not call either method.** They do see a member's work email on the user rows a
  granted page already reads, as DoU's own screens do.

## Alternatives

- **Read my own from the user cache like everyone else's.** Rejected: rows written before this change
  still hold the sign-up email, and nothing tells the two apart.
- **Clear `email` from old rows with a cache migration.** Rejected: it would also have to run in every
  installed app's own store, and the direct read is needed anyway to know "none registered".
- **Keep the work email in a cache field of its own.** Rejected: the member answers use `email`, so
  the data layer would rename a field on some answers and not on others.

## Consequences

- Opening the profile screen asks the server once; without a verified socket it says after eight seconds that
  it could not load.
- The two addresses are labelled apart everywhere: "Work email" and "Sign-up email".
- My own row cached before this change may still hold the sign-up email, and a mini app granted `user` can
  read it there, as it could before. DoU's own screens never show it.

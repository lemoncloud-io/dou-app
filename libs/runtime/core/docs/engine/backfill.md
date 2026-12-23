# Backfill of past messages

Message search reads only what the device has cached. `src/engine/backfill/` fills that cache with older
messages a little at a time while the app is idle, so a search finds messages from rooms and dates the
person never scrolled to. It asks the server through the ordinary `chat.feed` page and writes through the
ordinary cache write, one room's page per write; there is no server API of its own.

The engine knows nothing about chat. It walks **units** (a room) whose items carry whole numbers (a
`chatNo`), and everything that could change is a part handed to its constructor:

| Part        | Interface               | Today                                                                                       |
| ----------- | ----------------------- | ------------------------------------------------------------------------------------------- |
| what        | `BackfillTarget`        | `ChatBackfillTarget`: a room's rows, read with `cacheReadList`, fetched with `refreshList`  |
| which first | `BackfillOrderStrategy` | `RecentActivityFirst`                                                                       |
| how deep    | `BackfillWindowPolicy`  | `FixedDepth`: the newest `sync.backfill.chat.depth` numbers of each room                    |
| when not    | `BackfillGate`          | socket verified, no place or cloud switch, app in front, no feed or send waiting, turned on |
| how much    | `BackfillBudget`        | `IntervalAndDailyBudget`: a pause between pages, a cap per run and a cap per day            |
| what's done | `BackfillProgressStore` | `MetaProgressStore`: one confirmed range per room, in the cache's `meta` rows               |
| when        | `BackfillScheduler`     | `ForegroundPeriodicScheduler`: when the app comes to the front, then on a period            |

Every number comes from the `sync.backfill.*` keys of `@chatic/config`; the engine and the parts hold none.
The one exception is the feed's own page limit of 50, a fact about the server that `ChatBackfillTarget` holds.

## One step

A room's progress is one range `[low, high]` of numbers known to be in the cache or known not to exist.
A step picks the next window next to that range: the numbers that arrived above `high` first, from the bottom
up so the range stays in one piece, then the page below `low`, never under the depth floor.

- If every number of the window is already cached, the range grows without a request.
- Otherwise the page is fetched. A returned cursor above the window's low means the server answered only
  part of it, so only that part is confirmed. When the window lies above the range, the rest is asked for
  before anything is confirmed, because confirming the top alone would leave a hole inside the range.
- A cursor of 0 is the start of what this member may see: the range then reaches the floor.
- A room with no range first gets an empty one just above its newest message. The range is written after a page
  only if the room is still listed and the stored range is what the step read, so a cache clear while the page was
  on its way wins, on a room's first page too. A clear forgets the range before and after it removes the rows.

One page per room, then the next room, so a long room does not hold up the others.

## Pausing and stopping

A closed gate suspends the run where it is; it goes on when every gate is open again. The gates are looked at once
more after the page is counted, with nothing awaited between that look and the request. A run ends when all rooms
are done, when a budget is spent, or when the engine is stopped. A failed request counts against the
budgets, makes the next wait double up to a ceiling, and a room that keeps failing is left for the next run.

## Who mounts it

`runtime.data.useBackfill({ channels, isForeground })` builds the engine for the selected cloud and its user,
and is mounted once per app by `MessageBackfillRunner` in `apps/web` and `apps/desktop-web`. It leaves out the
room that is open, whose feed loads its own pages; the room is taken up again, in the same run, once it is closed. `useChatFeed` and the send hooks announce when a person is
waiting; that is all they do for it.

The rows and the range live in the same partition (`cid`, `uid`). How the marks are stored and retired is in
[`@chatic/data-local`](../../../../core/data/docs/local/README.md#backfill-marks).

## Limits

- Only rooms the app lists for the selected place, plus the note-to-self rooms, are filled.
- A phone app whose native runtime predates the five `syncMeta` backfill methods refuses them, so the page's
  run ends with a warning and nothing is fetched until the app is updated.
- The desktop app keeps at most 1,000 messages a room (`maxChatsPerChannel`). A greater depth would fetch pages that
  the cache drops again while the range still counts them.
- Not every wait is announced: text shared into a room, the desktop's resend of unsent messages, older files of a
  room and a desktop thread's first message do not pause the backfill.
- Rows evicted by the browser under storage pressure leave a confirmed range that is no longer true.
- A page of old history can carry edit notices, and the repository then re-reads the messages they name
  with `chat.get`. Those reads are not counted in the budgets.

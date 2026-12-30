# telemetry — statistics on the log pipeline

Performance traces and usage events reach the server the way logs do: as entries on the same hub,
in the same upload queue, through the same `report-bulk` request. What makes them statistics is
`kind` (`trace` · `sample` · `event`), their numbers as structured fields the server aggregates, a
queue share of their own, and a sampling policy that decides which runs send them. The entry contract
and the sampling mechanism are `@chatic/logger`'s
([docs/sampling](../../../../libs/foundation/logger/docs/sampling/README.md)); this document is how this app
wires them. Code: `src/app/runtime/telemetry/`.

## Boot (`main.tsx`)

`startTelemetry({ context: readLogContext, … })` runs after boot-order steps 4–7 in
[logging.md](./logging.md) and before the performance traces and the web vitals, so everything the run records is decided by one policy:

1. **The run's policy is read synchronously** — the last fetched one while its `ttlSec` holds, else
   the default, `{ version: 0, enabled: false }`. It is fixed for the run.
2. **A `TelemetryRecorder`** is built over that sampler and the app's catalogue, and handed to the
   performance traces (`setPerfTelemetryRecorder`) so a trace's pipeline branch has somewhere to go.
3. **The usage session starts** (`session_start`).
4. **The policy is fetched again**, now and every minute. A fetched policy is saved for the next run;
   this run takes only its kill switch and its debugging overrides. A failed fetch changes nothing.

**With the default policy nothing is recorded.** No entry is built, nothing reaches the queue or the
bridge. That is what a run starts with when no policy was ever stored — the first run after an
install — and what a run on a build the policy excludes keeps.

## The built-in policy

The server has no policy route yet, so the app serves its own (`BUILT_IN_TELEMETRY_POLICY`,
`policy.ts`). It collects where a statistic can survive the trip and nowhere else:

| Where                    | Matched as                  |
| ------------------------ | --------------------------- |
| iOS and Android apps     | `host: app`, the platform   |
| the web in a browser tab | `host: browser`             |
| DoU Studio               | `app: studio`               |
| any other desktop shell  | no rule — nothing collected |

Every mobile app this web runs in has a statistics share in its native queue (it arrived in 0.29.2,
below the app version floor), so the rules carry no version bound. A desktop shell runs the web as
`host: app` with `platform: desktop`, so the two platform rules leave it out; Studio is let in by its
`app`, at any version. The Electron app, `desktop-web` and the CLI have no rule: they do not run this
web, so a rule here would match nothing. The policy keeps `version: 1`, so `pv` on the phone apps' and
the browser's statistics does not change. A Studio that stored the policy before the rule existed
starts collecting on its second run after the web deploy.

Studio's queue has no separate statistics share: logs and statistics are one list of 2,000 entries or 2 MiB,
oldest dropped first, and it counts no drops. A Studio that cannot upload for long can lose older logs to
newer statistics.

| Records                                                                                                             | Rate       |
| ------------------------------------------------------------------------------------------------------------------- | ---------- |
| `perf.boot`, `perf.first_screen`, `perf.cloud_switch`, `perf.site_switch`, `perf.web_vitals`, `perf.chat_room_open` | every run  |
| every other `perf.*`                                                                                                | 1 run in 5 |
| `usage.*`                                                                                                           | every run  |

The full-rate records are the ones with a performance target, plus the room open, whose slow tail is
the question — a sample misses the tail. Usage is kept whole because a sampled user count is not a
user count. The policy is reused at a run's start for a week (`ttlSec`), so a user who opens the app
once a day is not left on the default; a newer policy still takes over as soon as a run fetches it,
and its kill switch applies at once. Turning statistics off without a server route is a web deploy
that wires `disabledTelemetryPolicySource` again.

**Development override.** In a development build, a policy document stored in `localStorage` under
`@chatic/web.telemetry.policy.override` wins over everything else, so statistics can be checked end
to end before the server serves a policy. A production build never reads it.

```js
localStorage.setItem(
    '@chatic/web.telemetry.policy.override',
    JSON.stringify({ version: 1, enabled: true, defaults: { perf: 1, usage: 1 } })
);
```

## What it records

| Record                   | Kind           | When                                                                                                                                   |
| ------------------------ | -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `perf.*` traces          | trace / sample | every performance trace — see [performance.md](./performance.md)                                                                       |
| `perf.web_vitals`        | sample         | FCP, LCP, INP, CLS (×1000), TTFB. INP and CLS when the page is hidden                                                                  |
| `perf.long_tasks`        | sample         | leaving a screen that had long tasks: `count`, `total_ms`, `max_ms`                                                                    |
| `perf.telemetry_dropped` | sample         | at most once a minute, statistics the queue dropped for room                                                                           |
| `perf.api_request`       | sample         | an HTTP request finished, by endpoint template and `backend` (`relay`/`cloud`) — 10 a minute at most (`libs/core/transport` docs/http) |
| `perf.image_load`        | sample         | a chat image the cache resolved: from the store, the network or its signed address — 12 a minute at most                               |
| `perf.image_refresh`     | sample         | a message read again because an image's or a file's address stopped loading — 6 a minute at most                                       |
| `usage.session_start`    | event          | the run starts (`start=cold`), or a return after 30+ minutes away (`resume`)                                                           |
| `usage.session_end`      | event          | before that `resume`: the old session's `duration_ms` and `screens`                                                                    |
| `usage.screen_view`      | event          | the route template changes: `screen`, `prev_screen`, `prev_dwell_ms`                                                                   |
| `usage.app_icon_change`  | event          | the user switched the app icon in the picker and the app applied it: `from`, `to`                                                      |
| `usage.app_icon_in_use`  | event          | once per usage session, in an app that can switch icons: `icon`, the one the app has on record                                         |

The usage list stops at screens, sessions and the app icon on purpose: the rest of the usage
catalogue is still being settled, and an event cannot be renamed once it has data behind it.

**The app icon events** (`src/app/runtime/telemetry/appIcon.ts`). The change event alone cannot say
how many users have each icon — most users never open the picker, and it leaves them uncounted — so
`app_icon_in_use` reports the icon every session starts with. It is sent after the `WebAppReady`
handshake (a request posted before it can reach the app ahead of its router), only when the
handshake lists `FetchAppIcon` (which leaves out the desktop app), and again on every later session
of the run, since a run can sit in the background for days. An app that answers `supported: false`
reports nothing. A re-pick of the icon already in use is not a change and is not recorded.

Both events read the icon name the app has **stored**, not what the launcher shows: the app answers
`FetchAppIcon` from its own storage, and that value can go stale until the next switch to a
different icon (`apps/mobile/docs/native/app-icons.md` § Switching). `icon` and `from` are therefore
"the icon on record", which matches the home screen in every case but that one.

The icon values are the app's own ids, listed in `APP_ICON_IDS`, with the primary icon's three names
(`null`, `'default'`, `DefaultIcon`) folded into one.
An id this build does not know yet is sent as `other`, so an icon added to the app before this list
is still counted — add its id to `APP_ICON_IDS` to have it named.

**A screen is a route template.** `routeTemplateOf` derives the templates from the `ROUTES` table
(`/channels/:id/room`) and matches a path with the router's own ranking. Every entry, logs included,
carries the template as `routeTemplate` beside the actual path in `route`. A path no route defines has
no template — never the path itself, which would split the axis into one group per id.

## The log context

`readLogContext` adds seven fields for statistics, and every log entry carries them too:

| Field           | Value                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| `sessionId`     | the usage session's id                                                                                   |
| `app`           | which DoU app this is — see below                                                                        |
| `platform`      | the injected `ios` / `android` in the phone app, `desktop` in a desktop shell, `web` in a standalone tab |
| `host`          | `app` inside the app, `browser` standalone                                                               |
| `network`       | the browser's `effectiveType`, where there is one (not on WebKit)                                        |
| `locale`        | the document language, or the browser's                                                                  |
| `routeTemplate` | as above                                                                                                 |

`app` tells the products that run this web apart (`src/app/runtime/logging/logApp.ts`):

| `app`           | When                                                                          |
| --------------- | ----------------------------------------------------------------------------- |
| `web`           | no shell: no bridge on the page                                               |
| `mobile`        | the shell injected `CHATIC_APP_PLATFORM` `ios` or `android`                   |
| `studio`        | `CHATIC_APP_APPLICATION` is `chatic-desktop-tauri`                            |
| `desktop`       | `CHATIC_APP_APPLICATION` is `chatic-desktop`                                  |
| `unknown-shell` | any other shell — never `web`, which would mix its entries into the browser's |

A shell is there when the page has its bridge, even if it declares that the page keeps its own logs (`host` is
then `browser`). `desktop` is recognised for the day the Electron app loads this web; today it loads `desktop-web`,
so nothing sends it. A shell that injects neither a phone platform, `desktop`, nor a known application keeps `platform: web`.
`os` is still the injected `CHATIC_APP_PLATFORM` as it is.

## Upload

The uploader sends up to 100 entries per request (logs and statistics together) and hands every
drawn batch's statistics to `selectTelemetryForUpload`. That is where a statistic made **natively**
gets its verdict: `boot` and `first_screen` are written by the app before anything knows the policy,
unjudged, and the web judges them by their run id when it draws them from the app's queue — an
unsampled one is acknowledged and never sent. With statistics switched off, every queued statistic
goes the same way.

In the app, the web relays each entry over `SendLog`. The bridge codec carries `kind` and the
statistics fields, and the forwarder never folds a statistic into a "+N identical" line.

## What is not wired here

- **The policy source** is the built-in policy until the server serves one; it then becomes
  `@chatic/http`'s `TelemetryPolicyHttpGateway`.
- **`session_start`'s `entry`** is `icon` for every run inside the app — a push or link entry is not
  distinguished yet.

## Things to know when reading the data

- **Entries uploaded before `app` existed have none**, and Studio's say `platform: web`. From the web deploy that
  added it, Studio's say `platform: desktop`, so a chart by platform moves them from one line to the other. An
  entry still waiting in a shell's queue at that deploy gets its `app` and keeps its old `platform`, so a few say
  `studio` and `web`.
- **`seq` orders entries within one runtime of a run.** The web and the app's native side each count
  from 1 under the same run id, and a WebView reload restarts the web's count. Order across runtimes
  by `timestamp`.
- **A session rolls over on `visibilitychange`.** Whether an Android WebView fires it when the app
  goes to the background has not been checked; if it does not, an Android run is one long session.
- **An app build before 0.29.2 had no statistics share in its queue** and dropped `kind` on a
  restart. The app version floor keeps those builds from running this web at all, which is why the
  built-in policy needs no `minAppVersion`.

# @chatic/perf

**Performance traces, and the backends they are recorded on.** A trace has a start and a stop,
and in between it collects low-cardinality attributes and integer metrics. Where it is recorded
depends on the host, and can be two places at once: Firebase Performance in the mobile app (directly
in the native shell, over the bridge from the WebView) and the log pipeline, side by side, through
a fan-out backend. A host that never configures a backend records nothing.

This package holds the trace API, the limits every backend has to respect, the catalogue of what
each trace may carry and what of it Firebase receives, and the backends that do not need a native
SDK. The Firebase-backed backend lives in `apps/mobile`, because only the app has the SDK.

**Firebase receives exactly what it did before the pipeline was added.** The two are compared over
the same period, so the pipeline's extra room — sixteen attributes, the pipeline-only traces,
three more web vitals — is cut away on Firebase's side by `catalog.ts`. See [The catalogue](#the-catalogue).

## Why traces, and why Firebase

Firebase Performance times a trace itself, from its start call to its stop call. That shapes the
whole API: a call site opens a trace when the measured thing begins and stops it when it ends,
rather than measuring a duration and handing it over afterwards. Firebase gives two things the log
pipeline could not:

- **Percentiles in the console, with no offline work.** The log pipeline carried a number inside a
  length-capped `data` string, so every p95 meant downloading raw entries and computing it by hand.
- **Every session, not a sample.** The log pipeline used to sample one run in ten, because metrics
  competed with diagnostic logs for the upload queue. Firebase traces do not use that queue, so the
  native shell records every run.

The log pipeline is back beside it, on different terms: a trace there is a statistics entry with its
numbers as structured fields the server aggregates, it has a share of the upload queue of its own so
it never competes with logs, and whether a run is recorded is the server's sampling policy rather than
a constant. With no policy it records nothing; the web app serves one of its own until the server
has a route for it (`apps/web/docs/observability/telemetry.md`).

The WebView cannot record Firebase traces itself. The Firebase JS SDK would register the WebView as a
separate web app in the console, apart from the iOS and Android apps it runs inside. Its automatic
page-load and network traces would also see very little: messages arrive over the socket and the
bridge, not over HTTP. So the WebView forwards both ends of each trace to the native shell.

## Layout

```text
src/
  types.ts        PerfTraceName (closed) · PerfTraceStart · PerfTraceResult
  limits.ts       the per-trace limits, enforced for every backend
  catalog.ts      PERF_TRACE_CATALOG · firebaseResultOf · PERF_TELEMETRY_CATALOG
  PerfTrace.ts    PerfTrace (the handle) · PerfTraceBackend (the port) · NOOP_PERF_TRACE_BACKEND
  runtime.ts      the process slot: configurePerfTraces · startPerfTrace · adoptPerfTrace ·
                  recordPerfSample · resetPerfTraces
  traceId.ts      createPerfTraceId
  sampling.ts     PERF_SAMPLE_PERCENT · hashRunId · isSampledRun (the per-name run buckets)
  perfNow.ts      performance.now() where it exists, else Date.now()
  pageHides.ts    pageHideCount · isPageHidden — drop a measurement the page was hidden during
  activeTraces.ts set/get/clearActivePerfTrace · endPerfTrace — one trace in progress per name
  backends/
    DeferredPerfTraceBackend.ts            holds calls until the destination is known
    FanOutPerfTraceBackend.ts              the same calls to several backends; one failing costs no other
    FirebaseDimensionsPerfTraceBackend.ts  a backend cut down to what Firebase receives
    PipelinePerfTraceBackend.ts            statistics entries on the log pipeline, through a recorder
```

## The traces

`PerfTraceName` is a closed union. A name becomes a row in the Firebase console and a console alert
is set against that exact string, so a typo must not open a second row that nobody watches.

| Trace             | Start                                         | Stop                                     | Target                         |
| ----------------- | --------------------------------------------- | ---------------------------------------- | ------------------------------ |
| `boot`            | native provider construction (≈ JS entry)     | `WebAppReady` received                   | 1500ms at p95                  |
| `cloud_switch`    | cloud selected (the mutation hook)            | switch mutation settles                  | 1000ms at p95                  |
| `site_switch`     | place selected, past the same-place no-op     | `auth.switch` settles                    | 1000ms at p95                  |
| `web_vitals`      | — a sample (see below)                        | —                                        | FCP 1800ms / LCP 2500ms at p75 |
| `chat_room_open`  | the tap that opens a room                     | the room's first commit showing messages | none yet                       |
| `chat_room_sync`  | the same tap                                  | the room showing its synced, latest page | none yet                       |
| `bridge_request`  | — a sample (see below)                        | —                                        | none yet                       |
| `chat_send`       | the send of a text message                    | the server's answer to it                | none yet                       |
| `socket_verify`   | — a sample (see below)                        | —                                        | none yet                       |
| `first_screen`    | — a sample (see below)                        | —                                        | none yet                       |
| `socket_request`  | — a sample (see below)                        | —                                        | none yet                       |
| `chat_send_media` | — a sample (see below)                        | —                                        | none yet                       |
| `state_outbox`    | — a sample (see below)                        | —                                        | none yet                       |
| `invite_accept`   | Accept pressed, or a step resuming it         | the hand-over, or a stop for input       | none yet                       |
| `long_tasks`      | — a sample, pipeline only (not recorded yet)  | —                                        | none yet                       |
| `api_request`     | — a sample, pipeline only (the HTTP layer)    | —                                        | none yet                       |
| `screen_render`   | route entry, pipeline only (not recorded yet) | the screen's first meaningful paint      | none yet                       |
| `image_load`      | — a sample, pipeline only (the image cache)   | —                                        | none yet                       |
| `image_refresh`   | — a sample, pipeline only (an image re-read)  | —                                        | none yet                       |

The targets are not in code. They are judged in the Firebase console, where each is configured as a
performance alert threshold on its trace. They used to be a runtime table (`PERF_BUDGETS`) so a
log entry could carry an `overBudget` flag. That flag existed to give a server with no numeric query
one cheap filter. The console answers the question directly, so the table went with the flag.
`chat_room_open` has no target: it exists to find where the time goes, and a target should wait
until its distribution has been seen.

The attributes and metrics each trace carries are documented where the trace is taken. The boot
trace is in [`apps/mobile/docs/boot/boot-metrics.md`](../../../apps/mobile/docs/boot/boot-metrics.md).
The room-open trace and the web side are in
[`apps/web/docs/observability/performance.md`](../../../apps/web/docs/observability/performance.md).

## The handle

```ts
const trace = startPerfTrace('site_switch');
trace.putAttribute('outcome', 'ok'); // a low-cardinality dimension
trace.putMetric('message_count', 12); // an integer, last write wins
trace.mark('mount'); // ms since the trace started, first write wins
trace.stop(); // once; everything after is a no-op
```

- **`stop` is idempotent, and so is everything after it.** A caller that can end from two places
  (a success path and an unmount, say) records the first one, and the second cannot corrupt it.
- **`mark` keeps the first write.** A phase boundary that fires twice, through a re-render or a
  retry, was first reached at the first write.
- **Limits are enforced here, once.** The shapes are Firebase's; the counts are the log pipeline's:
    - 16 attributes and 32 metrics per trace (a new key past the cap is dropped, an existing one
      overwritten)
    - an attribute key is a letter, then up to 39 letters, digits or underscores, and must not use
      a reserved prefix
    - an attribute value is at most 100 characters
    - a metric name follows the key shape, up to 100 characters
    - metric values are integers

    The React Native SDK throws on an out-of-limit value, and the native SDK drops what gets past
    it, so enforcing Firebase's shapes at the source keeps every backend's fields well-formed.
    Firebase's own cap of five attributes is not applied here any more: it is applied on Firebase's
    side, from the catalogue, so a dimension added for the pipeline never pushes one Firebase already
    reports off the trace.

- **A trace keeps the backend it started on.** Swapping the process slot mid-flight leaves open
  traces where they began, so a start is never paired with a stop on another backend.

### Traces that cross the bridge: `adoptPerfTrace`

A notification tap happens in the native shell, but the room it opens is drawn in the WebView. The
native side starts `chat_room_open` at the tap and passes `{ id, startedAt }` with the navigation.
The WebView calls `adoptPerfTrace(name, id, startedAt)`, which returns a handle that does not
announce a start: the native side already has one running. It only delivers the stop, by id.

`startedAt` is wall-clock epoch ms, because the two runtimes' monotonic clocks share no origin. An
adopted handle's marks are measured from the native start, not from the hand-over, and that is what
makes the native half of the wait visible.

### Numbers that arrive finished: `recordPerfSample`

A web vital is reported by the browser after the fact, so it cannot be timed by a start and a stop.
`recordPerfSample('web_vitals', { attributes: { vital: 'lcp' }, metrics: { value_ms } })` records it
as a zero-length trace carrying the value in a metric. For these traces, read `value_ms` in the
console. The trace's own duration means nothing. The other samples:

- `bridge_request` — one bridge round trip, measured by the web's bridge client, read from its
  `rtt_ms` metric.
- `socket_verify` — one socket connection from `connecting` to authenticated, measured in
  `libs/runtime/core`. It is a sample rather than a start and a stop because the first connections
  happen before the WebView knows where traces go, and a held start would reach Firebase late.
- `first_screen` — the launch from the boot baseline to the moment the launch splash lifts,
  measured by the native shell. The `boot` trace stops at WebAppReady, before the first screen has
  painted, and its target is defined on that stop, so the later moment is recorded beside it.
- `socket_request` — one app-originated socket request's round trip, per request `type`, read from
  `rtt_ms`. `SocketManager.setRequestObserver` hands it over; the web samples and records it.
- `chat_send_media` — an attachment send (images, videos, documents), timed in
  `libs/runtime/core`. A sample because the native backend forgets a trace open for two minutes, and
  a large video's send can take longer.
- `state_outbox` — one state write's trip to the server (a read cursor, a notification setting, a
  room's name), read from `delivery_ms`, with `wait_socket_ms` and `attempts` beside it. The state
  outbox in `@chatic/data-*` hands it over through `libs/runtime/core`; the web samples and records it.
  A sample because the wait can outlast the two minutes a native trace is kept open.

### Traces several modules contribute to: the active trace

`chat_room_sync` is begun by a tap in the web, has its phases marked by `fetchRoomFeed` in
`libs/runtime/core` (which the tap itself can start, before the room exists), and is ended by the room
page. None of them can hand the handle to the next, so
they meet at `setActivePerfTrace(name, subject, trace)` / `getActivePerfTrace(name, subject)`: one
trace in progress per name, keyed by what it is about (the channel, here).

- **One per name.** The things measured this way happen one at a time — a user opens one room at a
  time — and a slot that overwrites needs no cleanup to stay small. A replaced trace can no longer be
  found by name; a module already holding it may still mark and stop it, and otherwise it is never
  stopped, which records nothing.
- **`clearActivePerfTrace(name, trace)` clears only that trace**, so a module finishing an old trace
  cannot clear the newer one that replaced it. `endPerfTrace(name, trace, outcome)` records the
  outcome, stops the trace and frees the slot if it still holds it. It takes the handle rather than a
  subject: a module ending the trace it took must not look it up by subject, which would end
  whichever trace replaced it.
- **`trace.hasMetric(key)`** lets the module that ends a trace ask whether a phase another module
  marks has been reached — the room page ends `chat_room_sync` on the first list emission after the
  sync marked `feed_done`.

## Backends

A backend has two methods and no return values. Nothing a caller does may wait on, or fail because
of, where a measurement is recorded.

- **The no-op backend** is what the slot holds until `configurePerfTraces` runs. It is also what it
  returns to on `resetPerfTraces`. That is why `apps/desktop`, `apps/desktop-web` and
  a plain browser tab record nothing: none of them configures a backend.
- **`FanOutPerfTraceBackend`** hands every call to several backends. A branch that throws is
  skipped, and each branch gets its own copy of a stop, so one branch can never cost another its
  record or change what it records.
- **`FirebaseDimensionsPerfTraceBackend`** stands in front of a Firebase-bound backend and passes
  only what Firebase receives (`firebaseResultOf`). A pipeline-only trace is never started there. A
  sample restricted by value (`web_vitals`) has its start held until the stop says whether Firebase
  takes it; start and stop of a sample are back to back, so nothing moves in time.
- **`PipelinePerfTraceBackend`** records a finished trace as a statistics entry through a recorder —
  `@chatic/logger`'s `TelemetryRecorder`, which applies the catalogue and the sampling policy. A
  `recordPerfSample` value becomes `kind: 'sample'`, anything else `kind: 'trace'` with its duration,
  stamped with the stop's wall-clock time (`endedAt`) so a replayed stop keeps when it happened. The
  recorder is read on each stop, because the host builds it after boot; with none, nothing is
  recorded. It replaces the old log fallback, which wrote a sentence with the numbers in a capped
  string and sampled one run in ten by a constant. Its optional `ambientAttributes` are dimensions of
  the run rather than of one trace: each is added to a trace whose catalog entry lists it and that does
  not carry it already, so no other trace gives the recorder a key to refuse. Both shells pass
  `session_owner` (`SESSION_OWNER_ATTRIBUTE`) — `web` or `native`, who holds the session this launch —
  which the catalog lists, for the pipeline only, on `boot`, `first_screen`, `chat_room_open`,
  `chat_room_sync` and `bridge_request`.
- **`DeferredPerfTraceBackend`** holds starts and stops, in order, until `resolve(target)` names
  the destination. It then replays everything onto it and forwards from then on.
    - The WebView uses it because the destination is only known from the WebAppReady reply, which
      lands after boot has already produced its first vitals.
    - It holds at most 100 calls, and drops new ones past the cap. That can keep a start whose stop
      is lost, which on the bridge leaves the native trace to expire unrecorded. Only boot-time
      samples are ever held, far fewer than the cap.
    - A replayed start reaches its backend late by however long the answer took. That is harmless
      for finished samples. It is also why nothing timed by its own start and stop should begin
      before boot completes.

The Firebase backend (`apps/mobile/src/app/services/firebase/perf/FirebasePerfTraceBackend.ts`)
holds each open Firebase trace by id until its stop arrives. It drops a trace left open for two
minutes without stopping it, and refuses a stop that arrives after that window. Firebase treats an
unstopped trace as one that never happened, which is the honest record of a wait that had no end.
Dropping only forgets the JS handle: the SDK keeps a started trace in native memory until the process
ends, which is why a trace should only be started where something is certain to stop it. The bridge
handlers check a name's shape rather than membership in `PerfTraceName`: the web deploys ahead of
the app, and an app build checking its own copy of the list would drop every trace added after it
shipped.

## The catalogue

`PERF_TRACE_CATALOG` lists, per trace, whether it is a timed `trace` or a `sample`, the attributes
and metrics it may record on the pipeline, and what Firebase receives:

- **The fourteen existing traces send Firebase everything they recorded before**, and nothing new.
  `catalog.spec.ts` pins that list by hand, trace by trace, so a change to what Firebase receives
  shows up as a failing test rather than a quiet difference in the console.
- **`long_tasks`, `api_request`, `screen_render`, `image_load` and `image_refresh` are
  pipeline-only** (`firebase: null`). Firebase never hears of them.
- **`web_vitals` reaches Firebase for `fcp` and `lcp` only.** INP, CLS (×1000, as an integer) and
  TTFB are recorded on the pipeline.

The pipeline drops an attribute or metric that is not in the catalogue, because every key becomes a
field the server stores. Attribute values are open: a performance dimension such as a request type
is not an enumeration. `PERF_TELEMETRY_CATALOG` is the same list keyed `perf.<name>`, the shape the
recorder reads.

## Wiring in each host

| Host                  | Backend                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile` native  | `FirebasePerfTraceBackend`, configured first in `DependencyProvider`, before the boot service opens its trace. It applies the Firebase filter itself to the names it knows; a name it does not know (a newer web's) is recorded as before, first five attributes, so the web can still deploy first. Native traces fan out to Firebase and to the app's queue, unjudged |
| `apps/web` in the app | `DeferredPerfTraceBackend` at boot. When the WebAppReady report lists both bridge messages it resolves to a fan-out of the bridge (behind the Firebase filter) and the pipeline; otherwise to the pipeline alone                                                                                                                                                        |
| `apps/web` in a tab   | Resolves to the pipeline alone                                                                                                                                                                                                                                                                                                                                          |
| everything else       | Nothing configured, so the no-op backend                                                                                                                                                                                                                                                                                                                                |

## Notes for implementers and tests

- **Sampling is a pure function of `runId`.** The native shell and the WebView already share the run id
  (native issues it and injects it as `window.CHATIC_APP_RUN_ID`), so deciding from it alone gives both
  runtimes the same answer with no bridge message, and so none of the "web deploys before the app"
  problem a new message would bring. The unit is one run: a sampled run reports all its metrics and an
  unsampled one none, which keeps the distribution unskewed and keeps within-session correlation (was
  the run with the slow boot also slow to switch?). A missing `runId` is never sampled, since the two
  runtimes could not agree on it. The hash is FNV-1a with `Math.imul`, chosen because it is short,
  dependency-free and byte-identical wherever it runs.
- **Hidden time is dropped by counting hides, not by timestamps.** `pageHideCount()` is taken when a
  measurement starts and compared when it ends; a count needs no clock, so it cannot disagree with
  whichever clock the measurement uses. The listener attaches on the first call, and with no document
  (a native runtime, a test without jsdom) the count stays 0.
- **Wrap the whole fan-out in the deferring backend**, not each branch: held calls are then released to
  every branch in one order, so no branch sees a stop before its start. A throw in one branch is
  swallowed and never re-thrown, since measurement must not surface as an app error.
- `resetPerfTraces()` is the teardown. The slot is module state, and a suite that configures it
  without resetting leaks a backend into the next file.
- A fake backend is `{ start: jest.fn(), stop: jest.fn() }`. Assert on what `stop` received, which
  is the whole record.
- `samplePercent` pins `isSampledRun` in tests. Pass `100` or `0` rather than searching for a run
  id that hashes the way you need.
- On the web the pipeline branch reads its recorder from `setPerfTelemetryRecorder`
  (`apps/web/src/app/runtime/perf/webPerfTraces.ts`), which the web's telemetry runtime sets at boot.
  In the app, native traces fan out to Firebase and to an unjudged native recorder (`provider.ts`).

## How to verify

```bash
npx tsc -b libs/foundation/perf/tsconfig.json
npx jest --config libs/foundation/perf/jest.config.js
```

On a device, turn on Firebase Performance's debug logging and watch the traces go out:

- iOS: add `-FIRDebugEnabled` to the scheme's launch arguments, then look for `Logging trace metric`
  in the Xcode console.
- Android: add
  `<meta-data android:name="firebase_performance_logcat_enabled" android:value="true" />` to the
  manifest, then run `adb logcat -s FirebasePerformance`.

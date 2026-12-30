# sampling — which statistics a run keeps, and how they are built

> Overview in the [lib README](../../README.md) · Canonical code:
> [sampling/policy.ts](../../src/sampling/policy.ts) ·
> [sampling/TelemetrySampler.ts](../../src/sampling/TelemetrySampler.ts) ·
> [sampling/catalog.ts](../../src/sampling/catalog.ts) ·
> [sampling/TelemetryRecorder.ts](../../src/sampling/TelemetryRecorder.ts)

Performance measurements and usage events travel the log pipeline as statistics entries (`kind`
`trace`, `sample` or `event` — see [docs/entries/](../entries/README.md#kinds)). This module decides
which of them a run keeps and builds the ones it keeps. **Logs never pass through it**: every log is
sent, as it always was. Sampling a log would drop exactly the run someone later needs to debug.

## Layout

```text
sampling/
  bucket.ts             fnv1a32 · samplingBucket — where a run falls in [0, 1) for a stream
  policy.ts             TelemetryPolicy · DEFAULT_TELEMETRY_POLICY · parseTelemetryPolicy · resolveTelemetryRate
  TelemetrySampler.ts   the per-run verdict, and the drain-time selector for the uploader
  catalog.ts            TelemetryCatalog · validateTelemetryRecord — the closed list of records
  TelemetryRecorder.ts  catalogue check → verdict → entry → publish
  telemetrySlot.ts      setTelemetryRecorder · recordTelemetry — the process recorder
```

## The verdict

```text
sampled(stream) = bucket(runId, salt(stream)) < rate(stream, tag, context)
bucket          = FNV-1a(runId + ":" + salt) % 10000 / 10000
stream          = perf (trace · sample) | usage (event)
```

- **It is a pure function of the run id.** A sampled run sends every record of that stream, so a slow trace can be read beside the rest of its run. The same run gets the same answer in a later upload cycle and in another runtime, which is what lets a native record be judged after the fact (below).
- **Each stream has its own salt** (`perf`, `usage`), so a run can be sampled for one stream and not the other. The salts are part of the contract: changing one reshuffles every run.
- A rate of 0 keeps nothing, 1 keeps everything, and a fractional rate needs a run id — without one the record is not kept, since its answer could not be consistent.
- The hash is the one `@chatic/perf` already uses for its own run sampling, restated because this package imports nothing.

## The policy

The server owns the policy document; `parseTelemetryPolicy` is the only way one enters the code.

```jsonc
{
    "version": 7,
    "ttlSec": 3600,
    "enabled": true, // false is the statistics kill switch; logs are unaffected
    "defaults": { "perf": 0.2, "usage": 1.0 },
    "rules": [{ "match": { "stream": "perf", "tag": "perf.chat_room_open" }, "rate": 1.0 }],
    "force": [{ "uid": "<uid>", "until": "2026-10-26T00:00:00+09:00" }],
}
```

`resolveTelemetryRate` reads it in this order: the kill switch; a live override (`force` — 100%,
and an override past its `until` is ignored); the **first** rule whose every `match` key matches the
record's (`stream`, `tag`, `app`, `platform`, `host`, `appVersion`, `webVersion` exactly; `minAppVersion` as
"this app version or later"); the stream's default. A stream with no default is not collected — a
policy has to say what it wants.

**`minAppVersion` is how statistics are turned on for the app safely.** An app build from before the
statistics queue share stores a relayed statistic as a plain log and loses its `kind` on a restart, so
a policy enables the app with one rule per mobile platform —
`{ host: 'app', platform: 'ios', minAppVersion: '<first build with the share>' }` and the same for
`android` — and the standalone web with `{ host: 'browser' }`, leaving older builds at the default.
The platform belongs in the rule: a desktop shell also runs the web as `host: 'app'` (with
`platform: 'desktop'`), on a version line of its own that a mobile minimum says nothing about; such a
shell is matched by its `app` instead. The comparison is
numeric, part by part (`1.10.0` is after `1.9.0`, a missing part is zero); a record with no app
version (the standalone web) or one that does not parse (`1.2.0-beta`) never matches it, and a rule
whose minimum is not a version is dropped when the policy is read.

The parser is conservative item by item. A document without an integer `version` is not a policy
(the caller falls back to the last stored one, then the default). `enabled` must be exactly `true`.
A rate outside `0..1` is dropped, a rule with a match key this build does not know is dropped whole
rather than read more broadly than it was meant, and an override without a readable expiry is
ignored.

**The default is off.** `DEFAULT_TELEMETRY_POLICY` is `{ version: 0, enabled: false }`: a run that
never received a policy creates no statistics entries at all. That is what lets the client ship
before the server serves a policy — no statistics entry reaches the wire until one does. The web app
does not wait for that: it serves a policy of its own (`apps/web/docs/observability/telemetry.md`).

### When it applies

`TelemetrySampler` takes the policy once, at the run's start, and keeps its rules and rates for the
whole run: a rate that changed mid-run would leave half a run's records. Only the two switches meant
to act at once are refreshed while the run goes on, through `updateSwitches` — the kill switch and
the overrides, read on every upload cycle. Pass it only a policy that was actually read: handing it
the default after a failed read would switch statistics off and empty every queued one.

## Who judges

- **A statistic made on the web** is judged when it is made, and an unsampled one never becomes an entry — no queue slot, no bridge hop.
- **A statistic made natively** (`boot`, `first_screen`) is queued unjudged, because native code does not read the policy. `TelemetrySampler.selectForUpload`, handed to the uploader as `selectTelemetry` ([docs/upload/](../upload/README.md#the-schedule)), judges it as the batch is drawn: kept ones are stamped with `sr`/`pv`, the others are acknowledged without being sent.
- **With statistics switched off** (`enabled: false`), `selectForUpload` keeps nothing, so whatever statistics are already queued are acknowledged and gone as they are drawn.

A record kept only because of an override carries the attribute `forced: '1'`, so it can be told
apart from a sampled run. It is written first among the attributes because the wire keeps only the
first 16, and losing it would make a forced record read as a sampled one.

## The catalogue

Statistics take a **closed** list: `TelemetryCatalog`, keyed by full tag (`perf.chat_room_open`,
`usage.screen_view` — the same name can be a trace and an event). Each item lists the kinds it can
be, the attributes it may carry and the metrics it may report. An attribute either has a closed set
of values — usage events take only enumerations and number bands like `2-5`, never free text — or
`true` for any short string, for performance dimensions such as a route template.

`validateTelemetryRecord` refuses a record the catalogue does not name, one of the wrong kind, and a
trace without a usable `durationMs`. An attribute or metric outside the item is dropped and the rest
of the record kept: one stray dimension should not cost the measurement. Metrics are integers — a
fractional value is rounded, a non-finite one dropped. Every attribute key becomes a field the server
stores, which is why keys cannot be made up at a call site.

The catalogue itself is supplied by the host; this module holds the mechanism, not the list.

## The recorder

```ts
const recorder = new TelemetryRecorder({
    publish: ingestLogEntry, // the same hub, listeners and queue a log reaches
    context: provideLogContext, // the provider the host also gives setLogContextProvider
    sampler: new TelemetrySampler({ policy, runId }),
    catalog,
    onReject: rejection => console.warn(rejection), // development builds
});

recorder.trace('chat_room_open', { durationMs, attrs: { entry: 'list' }, metrics: { mount } });
recorder.event('screen_view', { attrs: { screen: '/channels/:id' } });
```

In order: the catalogue check — refusals are reported even while statistics are off, so a bad call
site shows up in development before the policy is ever opened; the verdict; then the entry, stamped
like a log (context, `id`, `timestamp`) plus `kind`, the structured fields, `sr`, `pv` and a `seq`
that increases per kept record. The level is always `info`, the tag `perf.<name>` or `usage.<name>`,
and the message the bare name.

`onReject` must not call `logger`: a refusal is a coding mistake to fix, not an event worth a queue
slot. A throwing context provider or hook never stops a record.

## The process recorder

`setTelemetryRecorder` / `recordTelemetry` (`telemetrySlot.ts`) give code that measures but owns no
recorder a way to record — the HTTP layer, which every request passes through and which knows nothing
of policies or runs. The web sets it to its run's recorder at boot; until then, and in a host that
never sets it, `recordTelemetry` does nothing. It never throws.

## Notes for implementers and tests

- `policy.spec.ts`, `TelemetrySampler.spec.ts` and `TelemetryRecorder.spec.ts` pin the contract above: same run → same verdict, first match wins, an expired override is ignored, the default policy yields no entries, and catalogue refusals.
- The web wires it (`apps/web/src/app/runtime/telemetry/`, documented in `apps/web/docs/observability/telemetry.md`): it builds the sampler at boot from the stored policy, passes `selectForUpload` to its scheduler, and refreshes the switches every minute. Until the server route exists, the policy source is a policy built into the web (`BUILT_IN_TELEMETRY_POLICY`), which turns statistics on for app builds with the statistics share and for the web in a browser. The app records its native traces unjudged (`libs/host/mobile/src/perf/nativeTelemetryRecorder.ts`), for the web to judge on upload.

## Further reading

- [docs/entries/](../entries/README.md#kinds) — the statistics fields on an entry
- [docs/upload/](../upload/README.md#two-shares-logs-and-statistics) — the statistics share of the queue

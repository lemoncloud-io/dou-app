# The run record

The one description of the format. `runs.js check` enforces it with
[`schema/run.schema.json`](../../../../../apps/web/scenarios/schema/run.schema.json); when the format changes, `format`
goes up and this page changes with it.

One folder per run, outside the repository, never committed and never deleted by an agent on its own:

```
~/.dou/scenario-runs/<run id>/
├── summary.json
└── <scenario id>/            fail and blocked only
    ├── <actor>-query.json    a page_query taken right after the call that failed
    ├── <actor>-expect.json   a list: each page_expect answer that failed, or the answer that ended the steps
    └── <actor>-screen.png    dou-shellctl --profile <dir> screenshot <file> page
```

`<run id>` is `<YYYYMMDD>-<HHMM>-<scope in a word or two>`, lower case with dashes: `20260102-0304-channels-p0`, or
`…-five-ids` for a list of ids. The time is that of `started`.
No command writes the two JSON files: write them yourself from the tool's answer. A shortened `query.json` is fine when it keeps `url`,
`viewport`, `ready` and every element near the failure as they came; `expect.json` keeps each answer whole,
except for [what must not be in it](#what-must-not-be-in-it).
`dou-shellctl` is in `Contents/MacOS/` of the Studio app; the `screenshot` tool answers with a picture and writes no
file. The evidence is the actor's whose call failed, one set
per such actor. A `blocked` scenario that never reached its steps has no folder.

## `summary.json`

```json
{
    "format": 1,
    "run": "20260102-0304-channels-p0",
    "app": { "commit": "16f19904d", "address": "http://localhost:5023" },
    "studio": "0.8.0",
    "stage": "prod",
    "server": "local",
    "seeds": ["base", "chatting"],
    "device": "iphone-15",
    "language": "ko",
    "started": "2026-01-02T03:04:05+09:00",
    "ended": null,
    "scope": {
        "request": "channels, P0",
        "ids": ["web.channels.files.switch-tabs", "web.channels.room.send-text", "web.channels.room.push-opens-room"]
    },
    "results": [
        {
            "id": "web.channels.files.switch-tabs",
            "verdict": "pass",
            "flaky": false,
            "expect": [
                { "ok": true, "actual": { "selected": true } },
                { "ok": true, "actual": { "visible": true } }
            ],
            "duration_s": 14
        },
        {
            "id": "web.channels.room.send-text",
            "verdict": "fail",
            "flaky": true,
            "note": "The sent text did not show within 5 s; the confirming run passed",
            "expect": [
                { "ok": false, "actual": { "error": "not_found" } },
                { "ok": true, "actual": { "enabled": false } }
            ],
            "duration_s": 41
        }
    ]
}
```

| Field                | Value                                                                                                                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.commit`         | `git rev-parse --short HEAD` of the checkout that serves the local web; `unknown` for a deployed web                                                                                                                    |
| `app.address`        | The page's origin, no path, as `studio_get` shows it                                                                                                                                                                    |
| `studio`, `stage`    | The version `defaults read "/Applications/DoU Studio.app/Contents/Info" CFBundleShortVersionString` prints; `dev` for `DoU Studio Dev.app`, else `prod`                                                                 |
| `server`             | `server.selected` of `studio_get`: `local`, `dev` or `prod`                                                                                                                                                             |
| `seeds`              | The seeds loaded so far; `[]` on a server without seeds                                                                                                                                                                 |
| `device`, `language` | The preset id every profile starts from (`iphone-15`), and `ko`                                                                                                                                                         |
| `started`, `ended`   | `date +%Y-%m-%dT%H:%M:%S%z`; `started` is when you write the file first, `ended` is `null` until the last scenario is over                                                                                              |
| `scope.request`      | What was asked for, in a few words; add `(uncommitted changes)` when the checkout that serves the web has any                                                                                                           |
| `scope.ids`          | The `--ids` output of `runs.js list`, never shortened later                                                                                                                                                             |
| `verdict`            | `pass`, `fail`, `blocked`, `undefined`, `skipped`                                                                                                                                                                       |
| `blocked_by`         | With `blocked` only: `unnamed`, `tool`, `seed`, `env`                                                                                                                                                                   |
| `flaky`              | `true` only for a `fail` whose confirming run passed. When you corrected something in between (an input, a wait, a setting), start the note's reason with `corrected:` and say what: that run does not show a flaky app |
| `note`               | Required unless `pass`; a `pass` may have one. First `book:` when the book must change, then `step <n>:` when a step ended the scenario, then the reason                                                                |
| `expect`             | One entry per assertion, in the book's order; `[]` when the steps did not finish                                                                                                                                        |
| `expect[].actual`    | Only the keys the book asserts, from the answer's `actual`; `null` for a key the answer leaves out; `{ "error": "<code>" }` when the tool gave an error                                                                 |
| `duration_s`         | Whole seconds of the attempt recorded, from its first step to the end of the cleanup; loading a seed, preparing `given` and looking for the cause of a `fail` are left out                                              |

One id has one result. An id of `scope.ids` with no result, or with `skipped`, was **not judged**: `runs.js check` counts
it apart, and `runs.js list … --left-by <run>` gives it back for the next run. To carry on with a run that stopped, start
a new one with `--left-by` instead of editing the old one.

## What must not be in it

No account, phone number, e-mail address, verification or pairing code, token, invite link or real name, in
`summary.json` or in the evidence. Replace each with `***` in the two JSON files before you write them. Do not take a
screenshot while such a value is on screen: leave that screen or clear the field first, and say in `note` that the
picture is of another state.

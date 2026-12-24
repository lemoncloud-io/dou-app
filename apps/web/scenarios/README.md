# Scenario book

Every screen of `apps/web` gets one YAML file that lists its cases. An agent runs a scenario in DoU Studio with the
`page_*` tools: it reads the screen, carries out each step's intent, and judges each expectation with `page_expect`.
A scenario is not a script — `do` says what to achieve, `target` is a hint for finding the element.

```sh
npx nx run web:scenario-check   # schema, ids, case types, i18n keys, paths (its tests run in web:test)
```

## Layout

- `<feature>/<screen>.yml` — one screen. `<feature>` is a folder of `src/app/features/`.
- `schema/screen.schema.json` — the format. `check.js` adds the rules a schema cannot hold.
- `screen.id` is `web.<feature>.<screen>` and must match the path. A scenario id is `<screen.id>.<case>`; once
  given it never changes, because run records are joined by id.

## Screen fields

| Field            | Rule                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `id`             | `web.<feature>.<screen>`                                                                 |
| `kind`           | `route` or `overlay` (dialog, sheet, menu, full-screen mode)                             |
| `route`          | The path pattern; required for `route`, absent for `overlay`                             |
| `sources`        | Files that draw the screen; a change to one of them puts the screen's scenarios in scope |
| `overlays`       | Overlay screens opened from here, by their `<screen>` name                               |
| `docs`           | The module doc that explains the screen                                                  |
| `not_applicable` | `[{ type, reason }]` — case types that do not apply here, each with the reason           |

## Case types

Each screen answers all nine: a type has at least one scenario, or an entry in `screen.not_applicable`. Never both,
never neither.

| `type`       | Asks                                                                    |
| ------------ | ----------------------------------------------------------------------- |
| `happy`      | Does the main purpose work to the end?                                  |
| `empty`      | What shows when there is no data?                                       |
| `error`      | What shows on a server refusal, bad input or a missing thing?           |
| `permission` | What each role (owner, member, guest, someone who left) sees and cannot |
| `boundary`   | What happens at the limits of length, count and size?                   |
| `offline`    | What happens when the network drops, is slow, or comes back?            |
| `multi`      | How another user's or device's action reaches this screen               |
| `navigation` | Entering and leaving by address, back, a notification or a link         |
| `restore`    | Is the state right after a reload, a restart or an account switch?      |

## Scenario fields

| Field        | Rule                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `title`      | One English sentence stating the outcome                                                          |
| `priority`   | `P0`, `P1` or `P2`                                                                                |
| `status`     | `draft` (title only), `ready` (runs), `blocked` (cannot run yet), `undefined` (no policy decided) |
| `blocked_by` | With `blocked` only: `unnamed`, `tool`, `seed` or `env`. `note` says what is missing              |
| `actors`     | Role names (`owner`, `member`). Never an account, a profile folder or a real name                 |
| `seed`       | The starting data set the local backend loads                                                     |
| `studio`     | Studio state for the whole scenario: `device`, `net` (`online`, `offline`), `latency_ms`          |
| `given`      | What is true before the first step, in prose                                                      |
| `steps`      | `actor`, `do`, and optionally `target`, `input`, `path`, `studio`                                 |
| `expect`     | `actor`, `target`, `assert`, and optionally `within_ms`                                           |
| `cleanup`    | Steps that always run afterwards, pass or fail (bring the network back, remove a leftover row)    |
| `e2e`        | Playwright specs that cover the same case                                                         |

`ready` needs `priority`, `actors`, `seed`, `steps` and `expect`. `blocked` and `undefined` need `note`. A `blocked`
scenario keeps its steps so it can run the day the blocker is gone.

- `path` opens a screen by address (`page_navigate`). The agent binds a `:param` in it from the address of the
  screen it just opened. Click through only when the way there is what the scenario tests.
- A step's `studio` changes the environment mid-scenario (`studio_set`). Whatever a step changes, `cleanup` restores.
- `assert` takes the keys of `page_expect`: `visible`, `enabled`, `checked`, `expanded`, `selected`, `value`,
  `text`, `count`. Assert `count: 0` for something that must be gone. `within_ms` is the wait, 5000 by one call.
- `${run}`, the only placeholder, differs on every run, so a scenario never depends on what an earlier run left.

## Finding a target

A target is exactly one of these, tried in this order when writing a scenario:

1. `{ role, name }` — the role and accessible name, as `page_query` lists them.
2. `{ label }` — a label, placeholder or `aria-label`.
3. `{ testid }` — only the ids [`apps/web/README.md` § Semantic targets](../README.md#semantic-targets) lists, and
   ids that already exist. Do not add a `data-testid` for a scenario.
4. `{ text }` — visible text, for content such as a message row.

A scenario holds no coordinates, no CSS selectors of its own and no refs. The agent turns a target into the
tools' input: `role` and `name` as they are, `label` and `text` as `visibleText`, `testid` as
`selector: [data-testid="…"]`, `within_ms` as `timeoutMs`. An element none of the four finds makes the scenario
`blocked` with `blocked_by: unnamed`; the fix is an accessible name in the app.

## Names are i18n keys

A name that comes from the app's copy is written as its key: `name: 't:common.close'`. The whole value is the key —
no text around it. The agent resolves it with `public/locales/<language>/translation.json`; runs use `ko`. The
checker fails a key missing from `ko` or `en`. Text a person typed (a message, a room name) is written as it is, and
so is a name the app does not translate yet — list those in the pull request, they are defects.

## Verdicts

A run gives each scenario one of `pass`, `fail`, `blocked` (`unnamed`, `tool`, `seed`, `env`), `undefined` or
`skipped`. A failed scenario is not rerun until it passes: one more run to confirm, and a split result is `fail`
with `flaky: true`. Run records are not committed.

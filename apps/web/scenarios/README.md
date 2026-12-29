# Scenario book

Every screen of `apps/web` gets one YAML file that lists its cases. An agent runs a scenario in DoU Studio with the
`page_*` tools: it reads the screen, carries out each step's intent, and judges each expectation with `page_expect`.
A scenario is not a script — `do` says what to achieve, `target` is a hint for finding the element.

```sh
npx nx run web:scenario-check      # schema, ids, case types, i18n keys, paths (its tests run in web:test)
npx nx run web:scenario-coverage   # every route and page of the code has a screen file
node apps/web/scenarios/runs.js list channels --priority P0   # what a run of that scope holds, in running order
node apps/web/scenarios/runs.js check <run id>                # a run record is valid; its counts
```

How an agent runs them, call by call: the [`dou-scenario-run`](../../../docs/config/skills/dou-scenario-run/SKILL.md) skill.

## Layout

- `<feature>/<screen>.yml` — one screen. `<feature>` is a folder of `src/app/features/`, or `shared` for a screen
  that no single feature owns.
- `schema/screen.schema.json` — the format. `check.js` adds the rules a schema cannot hold.
- `schema/run.schema.json` — the format of a run record, which `runs.js` checks.
- `screen.id` is `web.<feature>.<screen>` and must match the path. A scenario id is `<screen.id>.<case>`; once
  given it never changes, because run records are joined by id.

## Screen fields

| Field            | Rule                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `id`             | `web.<feature>.<screen>`                                                                    |
| `kind`           | `route` or `overlay` (dialog, sheet, menu, full-screen mode)                                |
| `route`          | The path pattern; required for `route`, absent for `overlay`                                |
| `also_routes`    | `[{ route, reason }]` — other addresses this screen answers for, each with the reason       |
| `sources`        | Files that draw the screen; a change to one of them puts the screen's scenarios in scope    |
| `overlays`       | Overlay screens opened from here: `<screen>` in the same feature, else `<feature>.<screen>` |
| `docs`           | The module doc that explains the screen                                                     |
| `not_applicable` | `[{ type, reason }]` — case types that do not apply here, each with the reason              |

## Coverage

`coverage.js` compares the book with the code. The routes come from `ROUTES` in `routes/paths.ts` and from the route
arrays and `<Route>` elements under `src/app`, read as syntax; the pages are the files named `*Page.tsx`. Nobody keeps
a list of screens. It fails (`ERROR`) on:

- a declared route that no `screen.route` or `also_routes` claims — parameter names and query strings do not matter,
- a page file in no `screen.sources`,
- a case type with neither a scenario nor a `not_applicable` reason,
- an `overlays` entry that names no overlay file,
- a route it finds but cannot read (a computed path, a spread it cannot follow, a mount with no `<Route>` elements).

When a screen serves a second address, or a declared address has no screen of its own, claim it in `also_routes` of the
screen that answers for it, with the reason. A redirect whose behaviour is worth checking gets its own file instead,
as `help/topic-link.yml` does. A wildcard that only redirects needs neither; one that draws a page does.
An address the book claims and the code does not declare is a `NOTE`.

**Overlays are only searched for.** A `.tsx` file named like a dialog, sheet, menu, popover, drawer or viewer, or one
that renders such an element, that is in no `sources` is printed as a `CANDIDATE` and does not fail the check. The book
is the reference for overlays: the search cannot see one built from other parts, nor one drawn inside a file that some
screen already lists.

| Flag                 | Prints                                                                     |
| -------------------- | -------------------------------------------------------------------------- |
| `--table`            | The screen x case-type table too: a count, `n/a`, or `-` for an empty cell |
| `--changed <file>..` | Only the screens whose `sources` hold one of the files; nothing is checked |

```sh
git diff --name-only origin/develop | xargs node apps/web/scenarios/coverage.js --changed   # tracked files only
```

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
| `studio`     | Studio state for the whole scenario: `device`, `net`, `latency_ms`, `checkout`, `notify`          |
| `given`      | What is true before the first step, in prose                                                      |
| `steps`      | `actor`, `do`, and optionally `target`, `input`, `path`, `studio`                                 |
| `expect`     | `actor`, `target`, `assert`, and optionally `within_ms`                                           |
| `cleanup`    | Steps that always run afterwards, pass or fail (bring the network back, remove a leftover row)    |
| `e2e`        | Playwright specs that cover the same case                                                         |

`ready` needs `priority`, `actors`, `seed`, `steps` and `expect`. `blocked` and `undefined` need `note`. A `blocked`
scenario keeps its steps so it can run the day the blocker is gone. Write `status` regardless of role: needing a
role other than the owner does not make a scenario `blocked`.

`studio.checkout` reloads the page, so only the scenario's `studio` may set it, never a step. `web` is Studio's
`checkout.mode` `web`; `web-sandbox` adds `checkout.sandbox` `true`. Studio keeps both across launches, so after every
such run the agent sets `checkout.mode` back to `none` and `checkout.sandbox` to `false`. The sandbox turns on only in
a debug or dev-stage Studio, so until then a `web-sandbox` scenario is `blocked_by: env`. No step enters card details
or completes a payment. Store payments are still `blocked_by: env`.

## Test pushes

A step's `studio.push` sends a test push (`studio_push`): `{ title, body?, room? }`, in `steps` only. `room` is a room
id; `:channelId` is read from the address of the room the agent opened, like a `:param` in `path`, and a missing room
is written out as it is. `studio.notify` is `auto` or `inapp`. A scenario with a push sets `notify: inapp` in its own
`studio` (`auto` may raise a macOS notification, which the agent cannot click), and after the run the agent sets
`notify.mode` back to `auto`.

Studio puts a bracketed test marker before the title, so match the title as part of the name: `{ role: button, name }`,
or `{ text }` for a push without a room, whose banner is not a button. A test push carries no sender, reply number or
room name, so a scenario that needs one is `blocked_by: tool`.
A push from a real server does not reach the local backend: `blocked_by: env`.

## Verification codes

The local backend keeps every text message and email it would send in an outbox and delivers none of them. After the
agent asks for a code on screen, it reads the newest code sent to that number or address, so a verification code alone
does not make a scenario `blocked`.

- Write the step in prose: `do` is "read the newest code sent to the number and type it", `target` is the code field.
  The command that reads the outbox does not go in a scenario.
- Use a new number or address on every run, except where an invite already fixes the number. An address ends in
  `@example.test`; the server rewrites one that holds `@test`, and its code is then not found.
- The number field may start on +1, whatever the language. Pick +82 before typing a Korean number, or type it as
  `+82…`: the field takes the country from it.
- Run these on the local backend only, and say so in `given`. Another server may text a stranger.
- Earlier steps make an owner with a verified number, a 1:1 invite, or a cloud entered without signing in. Their
  absence from the seed does not make a scenario `blocked`.
- A scenario with another reason left (an injected server failure, paste, native sign-in) stays `blocked`, and its
  `blocked_by` and `note` name that reason. The server does not support linking an email to an account, so that flow
  stays `blocked_by: env`.
- A code that was read is not written into the run record.

## Steps and assertions

- `path` opens a screen by address (`page_navigate`). The agent binds a `:param` in it from the address of the
  screen it just opened. Click through only when the way there is what the scenario tests.
- A step's `studio` changes the environment mid-scenario (`studio_set`). Whatever a step changes, `cleanup` restores.
- `assert` takes the keys of `page_expect`: `visible`, `enabled`, `checked`, `expanded`, `selected`, `value`,
  `text`, `count`. Assert `count: 0` for something that must be gone. `within_ms` is the wait, 5000 by one call.
- `${run}`, the only placeholder, differs on every run, so a scenario never depends on what an earlier run left.

## Finding a target

A target is exactly one of these, tried in this order when writing a scenario:

1. `{ role, name }` — the role and accessible name, as `page_query` lists them.
2. `{ label }` — a label or `aria-label`; a placeholder only when the field has neither.
3. `{ testid }` — only the ids [`apps/web/README.md` § Semantic targets](../README.md#semantic-targets) lists, and
   ids that already exist. Do not add a `data-testid` for a scenario.
4. `{ text }` — visible text, for content such as a message row.

Elements behind a dialog are matched too. When one there has the same name as the dialog's button, assert the text of
`{ role: alertdialog }` or the `count` of both, and say so in `note`.

A scenario holds no coordinates, no CSS selectors of its own and no refs. The agent turns a target into the
tools' input: `role` and `name` as they are, `label` and `text` as `visibleText`, `testid` as
`selector: [data-testid="…"]`, `within_ms` as `timeoutMs`. An element none of the four finds makes the scenario
`blocked` with `blocked_by: unnamed`; the fix is an accessible name in the app. An element left without a name on
purpose (a decorative avatar, a hidden gesture) is not `unnamed`: judge the case by something else on the screen, or
give the reason that really stops the run and say in the note that the element stays unnamed.

## Names are i18n keys

A name that comes from the app's copy is written as its key: `name: 't:common.close'`. The whole value is the key —
no text around it. The agent resolves it with `public/locales/<language>/translation.json`; runs use `ko`. The
checker fails a key missing from `ko` or `en`. Text a person typed (a message, a room name) is written as it is, and
so is a name the app does not translate yet — list those in the pull request, they are defects.

A key whose message has `{{…}}` is written as an object in `name`, `label`, `text` and in an asserted `text` or
`value`: `{ t: chat.room.openProfile, vars: { name: 'member' } }`. `vars` names exactly the placeholders (a plural key
is written without its suffix and takes `count`); a value may hold `${run}`. A value unknown before the run is `'*'`:
the agent reads the screen for the text that matches the rest of the message, and two or more matches fail.

## Verdicts

A run gives each scenario one of `pass`, `fail`, `blocked` (`unnamed`, `tool`, `seed`, `env`), `undefined` or
`skipped`. A failed scenario is not rerun until it passes: one more run to confirm, and a split result is `fail`
with `flaky: true`. Run records are not committed; their format is in
[`record.md`](../../../docs/config/skills/dou-scenario-run/references/record.md).

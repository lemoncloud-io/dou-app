# Chatic

Nx monorepo (`apps/`, `libs/`); commands are in [`README.md`](./README.md). Branches start from `origin/develop` and
carry the domain noun of the work (`fix/revoked-session-recovery`, never a bare generated suffix). Remove merged worktrees with `yarn worktree:gc`; run native builds through the root `mobile:*` scripts, which queue them.

## Working order

Plan → code → verify → ship. Skills live in [`docs/config/skills/`](./docs/config/skills/) (linked from `.claude/skills/`);
open the one that applies and follow it. Where a task runs, on which model and effort: [`dou-plan/references/placement.md`](./docs/config/skills/dou-plan/references/placement.md), agents in `.claude/agents/`.

| Skill              | Open it when                                                                      |
| ------------------ | --------------------------------------------------------------------------------- |
| `dou-plan`         | a feature, refactor or multi-file change is asked for, before writing code        |
| `dou-verify`       | code changed and is about to be called done                                       |
| `dou-e2e`          | a web screen or flow changed, or a feature has no scenario                        |
| `dou-scenario-run` | scenarios of `apps/web/scenarios` are to be run in DoU Studio                     |
| `dou-chaos`        | session, transport, sync or retry code changed                                    |
| `dou-load`         | lists, caches, paging or performance changed                                      |
| `dou-property`     | state transitions, merging or ordering logic changed                              |
| `dou-failure-hunt` | before a release, after an incident, or asked to find what could break            |
| `dou-ratchet`      | the same correction or the same CI failure came back                              |
| `dou-cleanup`      | removing comments from a project, or lowering a ratchet baseline                  |
| `dou-ship`         | a change is finished: review (gate scope, [`REVIEW.md`](./REVIEW.md)), commit, PR |
| `dou-deploy`       | web, mobile, desktop-studio, cli or plugin is to be deployed or checked           |
| `dou-metrics`      | harness or delivery metrics are asked for, or a lane has merged                   |

## Structure

- Every project under `apps/` and `libs/` carries a `layer:*`, a `platform:*` (`any` `web` `mobile` `desktop` `node`) and a `formfactor:*` (`any` `mobile` `desktop`) tag; lint enforces the three.
- Layers, lowest first: `contract` → `foundation` → `core-lib` → `runtime` → `adapter` → `app`; `bridge` on the foundation, `ui` on foundation + core-lib, `binding` on runtime + bridge + ui, `feature` (headless) on foundation + contract + runtime.
- Where new code goes: ask [`docs/architecture/placement.md`](./docs/architecture/placement.md)'s questions in order. A port's implementations are a family under `libs/` with a README naming its contract suite.
- New ports, adapters, runtime modules, features and headless apps start from `nx g @chatic/tools:<port|adapter|runtime-module|feature|app>`; then follow [`recipes.md`](./docs/architecture/recipes.md).

## Copy these, not prose

- Repository hook: `apps/web/src/app/features/pairing/hooks/usePairingDevices.ts`
- Screen: `apps/web/src/app/features/mypage/pages/NotificationSettingsPage.tsx` and its `.test.tsx`
- Bridge message: [`libs/foundation/bridge-messages/README.md` § Adding a message](./libs/foundation/bridge-messages/README.md#adding-a-message), e.g. `SetBadgeCount` in `src/types/`
- e2e scenario: `apps/web-e2e/src/specs/room-mute.spec.ts`

## Machine-checked rules

`yarn gate` (affected lint, typecheck, test) · `check:doc-korean` · `check:code-korean` ·
`check:internal-paths` · `check:doc-links` · `check:env` · `node scripts/check-instructions-size.js` · commitlint. Write no new
comments (a lint ratchet enforces it); allowed: published SDK public-API JSDoc, `eslint-disable` with a reason, license headers.

## Language and public surface

Everything written into the repo or onto GitHub is English. Two exceptions, both by path: translation resources
(`**/locales/**`, `**/i18n/**`) and the `.ko.md` author documents inside `libs/mini-app/sdk/` and
`libs/mini-app/devtools/`, which change in the same PR as their English pair. Chat with the user is unaffected.
Public repo: no internal paths or issue numbers. Over ~100 lines (plan, report) is an HTML artifact shown in the session; PR bodies carry their own visuals.

## Module docs and ADRs

- Read a module's `README.md` and `docs/` before editing it; update them in the same change when behaviour moves. Code with no
  feature folder is documented by category (`docs/bridge/`).
- A module's `docs/` (not the root one): every category folder has a `README.md`, names answer "does this belong here?" (no `misc`, `common`,
  `architecture`), depth stops at `docs/<category>/<topic>.md`, nothing else directly under `docs/`. For `apps/web`,
  `diff <(ls apps/web/src/app/features) <(ls apps/web/docs/feature)` prints nothing.
- Root `docs/` holds `adr/`, `architecture/`, `infra/` and `config/skills/` only. A decision gets one numbered English ADR; a number is never
  reused, a superseded ADR keeps its file, and renumbering repoints every mention, bare `ADR-0NNN` prose included. Source code never names an ADR; the module doc carries the reasoning.

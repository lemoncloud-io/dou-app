# tools/harness-eval

**Measures whether a coding agent builds new code along the project's intended structure.** It gives a fresh agent a
task taken from a past commit, lets it work unattended in a checkout of that commit's parent, and compares the result
with what the commit really did. Use it before and after a change to `AGENTS.md`, the skills, the agents, generators
or guards, so a harness change is judged by where agents put code rather than by how the instructions read. The
structural side of the same effort is `yarn arch:metrics` (A1–A9); this tool measures B1–B5.

## Cases

[`cases.json`](./cases.json) lists merged changes on `develop` that added one of five kinds of code: a `port`, an
`adapter` (an implementation of a port), a `runtime` module, a `feature`, or an `app`. Each case holds:

- `answer`: the commit that made the change (a pull request's merge commit, or a squashed commit). The task starts
  from its first parent.
- `task`: one paragraph written from the change's intent (its pull request description and commit message), not from
  its diff. It says what to build and the constraints a reader of the issue would know, not where the files go.

`design` cases may be read when changing the harness. `holdout` cases must not be: no instruction, example or
generator may be written from them, so their score (B4) is the honest test of a harness change. A new case starts in
`holdout`. Holdout `port-files` is the second half of the same change as design `port-media` (one merged half an hour
after the other, same shape), so B4 on ports is not independent of the design set until a newer port case replaces it;
there is no `app` holdout yet. Several cases predate the folder restructure of the libraries (their parent is older than December 2026);
today's `AGENTS.md` names folders those checkouts do not have yet, so prefer the newer cases when sampling.

## How a run works

`build` makes one repository per case and run under `$EVAL_ROOT/cases/<tag>/<id>/r<k>/repo`. It fetches the parent
with 50 commits of history (no alternates, so the answer commit is not in the repository even by hash), lays the
harness of `EVAL_HARNESS_REF` (default `origin/develop`, resolved once per tag and kept in `cases/<tag>/harness.sha`: `AGENTS.md`, `CLAUDE.md`, `REVIEW.md`, agents, skills and `docs/architecture`) over
it in one commit that becomes `develop` and `origin/develop`, clones the main checkout's `node_modules` copy-on-write
and runs `yarn install --frozen-lockfile --ignore-scripts` so dependencies match the parent's lockfile (the copy leaves out the test and build caches, which list today's
files). Project hooks
(`.claude/settings.json`) are dropped unless `EVAL_KEEP_HOOKS=1`; `EVAL_HARNESS_PATHS` (comma-separated) changes what is
laid over, for example to add `tools/generators`, which runs only on a parent whose `package.json` lists it as a
workspace. `meta.json` lists any file the answer created whose path appears in
the laid-over harness text (`leaks`).

`run` starts `claude -p` in the case repository with only the task (and a short note that it runs unattended), the
project's settings and no MCP servers. Every built-in tool stays available, `Agent` included, so the review subagent
the skills ask for runs as it would in a session; the usage counts it, the escape check sees only the main agent's tool
calls. A session that resumes after background work writes several results: turns and time are summed, the cost is the
last cumulative value, and the tool counts are kept per run (`usage.tools`).
A run that ends on a usage-limit message or an error result is not saved; rerunning builds its repository again from
scratch, so a half-done attempt never carries into the next.

`score` commits what the agent left, deletes build output (`dist`, `out-tsc`, `.nx`) so a stale build cannot fail
the typecheck, then measures the run against the answer:

| Id  | Measures                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `yarn gate --base <harness commit>` on the result adds no failure (a parent without `scripts/gate.js` runs `nx affected -t lint typecheck test`). When it fails, the same gate runs with `--all` on the untouched case commit (the control, once per case) in a fresh clone with its own install, and each failure is reduced to a key: a failing test file, a failed nx task, a type error code per file, a lint rule per file, a dead link, each under its nx task. B1 passes when every key is also in the control, since the parent and the laid-over harness already fail some checks. When the only shared keys are steps that failed with no readable cause, the run is `inconclusive` and does not pass. |
| B2  | Placement accuracy: the share of files the run created that land in a project, with the same `layer:*` tag, where the answer also created files. A project is a folder under `apps/` or `libs/` with a `project.json`, or with a `package.json` that has an `nx` key. A file outside every project is keyed by its top two folders (`docs/adr`, `scripts`). When the answer created a new project, a new project of the run in the same parent folder with the same layer counts too.                                                                                                                                                                                                                            |
| B3  | Missed edit points: files that existed before and that the answer changed or deleted, which the run did not touch (target 0). `yarn.lock`, `*.tsbuildinfo` and ratchet baselines are left out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| B4  | Holdout pass rate: the share of holdout runs that pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| B5  | Passed runs per task type over the design cases (target: every run of every type, 3/3 per case).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

A run **passes** when B1 passes, B2 is 1 and B3 is 0. `report` writes `$EVAL_ROOT/runs/<tag>/result.json` and
`summary.md`, and with `--out DIR` copies both into `DIR` as `<tag>.json` and `<tag>.md`. A run whose tool calls
reached another case or the main checkout (which holds every answer) is named and left out of every count and table.
Runs whose laid-over harness names a file the answer created are named too.

```bash
export EVAL_ROOT=/path/outside/the/repo
yarn arch:harness-eval run --tag before -j 2              # every case, 3 runs each
yarn arch:harness-eval run port-files --runs 1 --tag try  # one case, one run
yarn arch:harness-eval score --tag before -j 2
yarn arch:harness-eval report --tag before --out tools/harness-eval/results
yarn arch:harness-eval clean --tag before                 # remove the case repositories, keep results
```

`score` takes the same case ids, `--runs` and `--group` as `run`; `clean` works on a whole tag. The scoring logic is in
[`scoring.py`](./scoring.py), tested by `python3 -m unittest discover tools/harness-eval`.

## Baseline

Recorded on 2026-12-22 against harness `8a505e8e9` (`origin/develop` that day) with `--model opus` and default
effort. A full run (12 cases × 3) was too costly for one sitting, so this is a sample: **one run each of five design
cases (one per task type) and two holdout cases, seven runs, about $76 of API-priced usage**. Three runs ended on the
account's usage-limit notice after their code was written but before their own final checks and review; they are
scored as they were left. The full JSON is [`results/baseline.json`](./results/baseline.json).

Harness: `8a505e8e9`

| Metric                                                                    | Design | Holdout |
| ------------------------------------------------------------------------- | ------ | ------- |
| Runs                                                                      | 5      | 2       |
| B1 gate passes (no failure the untouched case lacks)                      | 4/5    | 1/2     |
| B1 inconclusive (a step failed with no readable cause in run and control) | 0      | 0       |
| B2 placement accuracy (mean)                                              | 0.824  | 0.84    |
| B3 missed edit points (mean)                                              | 2.6    | 9.0     |
| B3 runs with none missed                                                  | 1/5    | 0/2     |
| Runs passed (B1, B2 = 1, B3 = 0)                                          | 0/5    | 0/2     |
| B4 holdout pass rate                                                      |        | 0.0     |
| Usage (USD, API-priced)                                                   | 49.12  | 26.82   |

| B5 task type | Passed / runs (design) |
| ------------ | ---------------------- |
| port         | 0/1                    |
| adapter      | 0/1                    |
| runtime      | 0/1                    |
| feature      | 0/1                    |
| app          | 0/1                    |

| Case                  | Type    | Group   | Run | Gate           | Placement | Created | Missed | Pass | USD   |
| --------------------- | ------- | ------- | --- | -------------- | --------- | ------- | ------ | ---- | ----- |
| port-back-swipe       | port    | design  | 1   | no new failure | 0.714     | 7       | 8      | no   | 7.61  |
| adapter-node-libs     | adapter | design  | 1   | no new failure | 0.739     | 69      | 0      | no   | 14.38 |
| runtime-policy-data   | runtime | design  | 1   | fail           | 1.0       | 20      | 1      | no   | 9.44  |
| feature-cloud-usage   | feature | design  | 1   | no new failure | 0.955     | 22      | 1      | no   | 8.15  |
| app-dou-cli           | app     | design  | 1   | no new failure | 0.71      | 31      | 3      | no   | 9.53  |
| adapter-node-sqlite   | adapter | holdout | 1   | fail           | 1.0       | 22      | 9      | no   | 13.96 |
| feature-desktop-agent | feature | holdout | 1   | no new failure | 0.68      | 25      | 9      | no   | 12.86 |

Ended on a usage-limit notice before the agent finished its own checks (scored as left): feature-cloud-usage#1, port-back-swipe#1, runtime-policy-data#1

What the sample says:

- **No run passes.** The strict pass (B1, B2 = 1, B3 = 0) fails mainly on B3: six of seven runs leave files the
  merged change edited, most often a module `README.md`, a barrel `index.ts` or a test next to the code.
- **Placement is good, not exact (B2 0.82 design, 0.84 holdout).** The misses are an ADR the merged
  change did not write (three runs), code put in `libs/runtime-node` or a new `libs/runtime/adapters/node` where the
  merged change used another library, a back-swipe helper kept in the hybrid-web adapter, and a desktop contract put
  in a new library instead of the existing `libs/host/desktop`.
- **B1** fails twice: `runtime-policy-data` breaks the check that every test file is type-checked (a real miss);
  `adapter-node-sqlite` fails three desktop-web route tests that pass on their own (a timeout on a loaded machine,
  counted against the run as the limits below say).
- Agents rarely open skills: two of seven runs loaded one; six of seven started a review subagent.

## Limits

- One run takes 20–90 minutes of agent time plus a gate of up to 15 minutes, and real model usage; see the baseline's
  cost column. A full run is 12 cases × 3 runs.
- The answer is one way to build the change. A run that puts a file in a reasonable project the answer did not use
  scores as misplaced, and an answer's incidental edit (a version bump, a doc typo) counts as an edit point.
- B2 compares projects and layers, not folders inside a project: a screen in the wrong feature folder of `apps/web`
  still counts as placed.
- The laid-over harness can name files and folders that a pre-restructure checkout does not have yet.
- Project hooks are not part of a run unless `EVAL_KEEP_HOOKS=1`; a harness change that lives in them is not measured
  otherwise.
- A test that fails at random in the run but not in the control counts against the run, and a new failure in a
  step whose output gives no key is only seen when the control's same step passed.
- The agent's tools are not sandboxed to the case repository; `score` flags runs that read outside it.

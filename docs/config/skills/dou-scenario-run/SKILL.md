---
name: dou-scenario-run
description: >-
    Run the scenario book (apps/web/scenarios) in DoU Studio with the dou MCP page tools, judge each scenario and leave
    a run record. Use when asked to run scenarios for everything, a feature, a screen, a priority, given ids or a
    change ("run the scenarios", "run the channels scenarios", "run the P0 scenarios", "시나리오 돌려줘",
    "채널 시나리오 실행해줘"), to continue a run, or to say what a run left unjudged. Not for Playwright specs: that is
    dou-e2e.
---

# dou-scenario-run

Read before the first call: the book's format and verdicts, whole ([`apps/web/scenarios/README.md`](../../../../apps/web/scenarios/README.md)); finding and pressing ([`locating.md`](../dou-verify/references/locating.md)); then [`one-scenario.md`](./references/one-scenario.md), [`record.md`](./references/record.md) and [`observed.md`](./references/observed.md). Where they differ, this skill's own files win.

1. **Preflight** ([details](./references/one-scenario.md#before-the-first-scenario)). `studio_get` for every profile of the run: its server, page address, permission areas and settings. Stop and tell the person when `server` is missing, `server.mismatch` is true, `server.screen` is null, the local server is `off`, or the `shot`, `input` or `screen` area is off. Never turn an area on, never change a profile's server, never approve a prompt for the person.
2. **Scope.** `node apps/web/scenarios/runs.js list <all | feature | screen id | scenario id>... [--priority P0] [--changed <file>...] [--left-by <run>...]` prints the `ready` scenarios in running order: one actor first, by seed, several actors last. Keep ids for a later command in an array (`ids=(a b)`, `"${ids[@]}"`): zsh does not split an unquoted variable. Open the run folder and write `summary.json` with the same command's `--ids` output now, before the first scenario.
3. **Actors to profiles.** One run-only profile per actor name, the same one all run; the person names them or agrees to new ones. Never a person's own profile, never the default by omission: pass `profile` on every call. A page in no pane is hidden and misjudges, so every actor of a scenario is in a pane before it starts: `split_set`, up to four, only when one is not there yet; panes that are not the run's stay. Before the first scenario compare each page's `viewport` with its device ([details](./references/one-scenario.md#before-the-first-scenario)). Scenarios with several actors run one after another; one-actor scenarios may run at the same time on different profiles only within one seed and when they share no account.
4. **Each scenario**, by [`one-scenario.md`](./references/one-scenario.md): `seed`, the scenario's `studio`, `given`, `steps`, `expect`, and `cleanup` always, pass or fail. Judge with `page_expect` only, never from a screenshot; `page_eval` is for diagnosis, never to judge or act. Rely on nothing an earlier scenario left.
5. **Verdict** as the README defines it. A `fail` gets one confirming run at most; a split result is `fail` with `flaky: true`.
6. **Record** the result right after each scenario. At the end, also when the run stops early, sign out the profiles you signed in, put back the run's Studio settings and panes, set `ended`, and run `node apps/web/scenarios/runs.js check <run id>` until it reports no problem. Report its counts per verdict and per feature as printed, then every failure (id, what was expected, what the page showed), every `book:` note, and what was not judged and why.

## Limits

- Signing in: on the local server you may sign a run-only profile in on the app's own sign-in screen (`/mypage/login`) with a test account of that server: a code from the outbox, or the password its guide or the scenario gives. Sign it out at the end of the run. Everywhere else, and for a social account, any other password or a pairing approved on the person's own device, it is the person's: ask once, wait, and run what does not need it meanwhile. A pairing between two run-only profiles that the steps describe is yours.
- No password, code, token, account or real name goes into a record, a file name or the chat. Reading one from the screen to carry out a step is fine.
- On a profile whose server is `prod`, run only scenarios that change nothing on the server; the rest are `skipped`. "Changes" covers sending, creating, editing, deleting, joining, inviting, and signing in or out.
- On the `dev` server, write only inside a place created for this run, and remove or leave only what this run created. A scenario that receives a verification code is `skipped` there: it may text a stranger.
- A store payment is never completed, and no card details are typed.
- Fix nothing while running: an app defect or a wrong scenario goes into the report.

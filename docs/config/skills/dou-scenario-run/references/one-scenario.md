# One scenario, call by call

Every `dou` call carries `profile`: the profile of the entry's `actor`.

## Before the first scenario

1. **Ask the person once, in one message**, for what you were not given: which profiles are for runs, and on the local
   server where the local backend's guide is. That guide says how to load a seed, what each seed holds, which test
   account is which actor, and how to read the outbox. This repository does not hold it. Without it, scenarios that need
   a seed or a sign-in you cannot do are `blocked` by `seed` or `env`.
2. **One Studio, one window.** Every profile of the run opens in the Studio that is already running. When none runs, start
   it once, as [`runtime-check.md`](../../dou-verify/references/runtime-check.md) says. A profile whose page is on the
   wrong address is the person's to move (Studio's Environment tab). The `server` fields of `studio_get` are described in
   [Server and screen](../../../../../apps/desktop-studio/docs/shell/studio.md#server-and-screen).
3. **Areas.** `shot`, `input` and `screen` are always needed. `app` is needed unless the language is already `ko` and the debug
   button is off; stop and tell the person when it is off. Tell them too that Claude Code may ask them to approve every `page_type` and `page_key` call, so a long run waits for them. `net`, `notify` and `checkout` are needed only by scenarios that set them, which are `blocked` by `tool` while the area is off.
4. **Actors.** Go through the list in order; each new actor name takes the next profile the person named. When the profiles run out, one may serve a second name, as long as no scenario of the list uses both names; sign it in or out as the scenario needs. Otherwise ask for one more profile; without it the scenario is `skipped`. Write the map
   down for yourself; it does not go into the record.
5. **Note what you will put back**: `screen` of `profiles_list` (panes, arrangement), and for each profile the `app`,
   `screen.device`, `screen.view`, `net`, `notify` and `checkout` values of `studio_get`.
6. **Set the run up**: `split_set { profiles: [...], preset }` with `single`, `halves`, `thirds` or `grid` for one to four profiles and the `rev` of `profiles_list`. Skip the call when every actor is in a pane already, and keep a pane that is not the run's: leave its profile in `profiles`. With more than four profiles, call it again before a scenario whose actors are not all in a pane. On each profile set `screen.device` `iphone-15` when it is another one, and apply the settings under "Studio's window" in [`observed.md`](./observed.md#studios-window).
7. **Compare the page's size with the device**: `viewport` of a `page_query` on each profile against the preset (`iphone-15` is 393 x 852). When they differ, set `screen.view` `device`, then, with two profiles, the preset `stacked` or `two-one` (one, three and four have no other); still different, run on, add the real size to `scope.request` (`(page 636 px wide)`), and name it in the `note` of each `fail` about layout or about something out of view.

## Before the steps

1. **`${run}`**: one value per attempt, the same for every actor: `r` plus the attempt's start as `HHMMSS` (`r150412`). A
   confirming run takes a new one.
2. **`seed`**: load it only while no scenario is running on any profile, and whenever it is not the seed loaded last (count on nothing the old one held), then do what [`observed.md`](./observed.md)
   says after a reset on every profile of the run. Load the same seed again only when a scenario changed or removed something the
   seed holds and the cleanup did not bring it back; an extra row named with `${run}` is not a reason. A backend may arrive with several seeds loaded: put them all in `seeds`, and still load the first scenario's seed yourself, unless the person says nobody used the data since. On the `dev`
   server there are no seeds: build the state by hand inside the run's place, or the scenario is `blocked` by `seed`.
3. **`cursor`** of `studio_get` on each actor's profile, for `studio_events` when a page changes by itself ([Steps](#steps)).
4. **`studio`** of the scenario, on the profile of every actor:

    | In the book                   | Call                                                                                                     | Put back                    |
    | ----------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------- |
    | `device: X`                   | `studio_set { key: "screen.device", value: X }`                                                          | `iphone-15`                 |
    | `net: offline` / `online`     | `studio_set { key: "net.offline", value: true / false }`                                                 | `false`                     |
    | `latency_ms: N`               | `studio_set { key: "net.latencyMs", value: N }`                                                          | `0`                         |
    | `checkout: none` / `web`      | `studio_set { key: "checkout.mode", value: "none" / "web" }`; the page reloads                           | `none`, and sandbox `false` |
    | `checkout: web-sandbox`       | the same with `web`, then `studio_set { key: "checkout.sandbox", value: true }`                          | `none`, and sandbox `false` |
    | `notify: X`                   | `studio_set { key: "notify.mode", value: X }`                                                            | `auto`                      |
    | `push: { title, body, room }` | `studio_push { title, body, roomId: <room> }`, no `cid` or `sid`; `':channelId'` is the room id you read | nothing                     |

    These are the values between scenarios. At the end of the run, set what you noted before it.

5. **`given`**: make each line true through the app, and check it with `page_expect` on something it makes visible.
   A line that only a screen of the steps shows is checked there, before the first step that changes anything.
   A line no screen shows (a server fact) is taken as true and named in `note` if the scenario then fails. A line that is false and that you cannot make true is `blocked`: `seed` for data, `env` for a service, switch or
   server, `tool` when no tool can do it.
    - **A feature switch**: the local web has some on that are off elsewhere. Read and set it on the Config screen of the app's debug panel, and put it back with the cleanup.
    - **An unused invite**: each accept uses one up and leaves the cloud's record on the device. Run the scenarios that need it unused first, and take a profile that has not entered that cloud. When the seed's invite may be spent, let the owner issue a new one through the app, or load the seed again.
6. **`date +%s`** now, and again after the cleanup; the difference is `duration_s`. Loading a seed and preparing `given` are left out of it.

## Steps

Take the entry's fields in this order: `studio`, `path`, then `target` with `input`. An entry with only `studio` or `path` is done with that, unless its `do` also says to look or wait. Finish one step before the next: never send a press or typing together with calls of a later step, because when it fails the page has moved on and the evidence is wrong. Read `expect` before the first step: for each `count: 0` you may have to see the thing on the way ([Expectations](#expectations)).

- **`path`**: `page_navigate { path }`. A seeded invite's `:code` and `:backend` come from the backend's guide, those of an invite issued in the steps from its link. Fill any other `:param` from `url` of a `page_query` on the screen just opened by the same
  actor (another actor's only when `do` says so). Ending on another path is not a failure by itself: the next step or
  expectation finds out. Its answer, and later the `url`, may lack a query the app has already used and dropped: compare the path only, and tell the screen by what it shows.
- **After a `path`, a press that opens a screen, or a reload**, repeat `page_query` for up to 5 seconds until `ready` is
  `complete`, the list is not empty and `url` is the new screen's. A room can pass all three while it is still loading messages: wait until its `status` element that says so is gone too. A path that reloads the page, such as `/auth/logout`,
  may answer `page_timeout`; wait until `url` is no longer that path, then the same way, and go on.
- **`target`**, as the README's "Finding a target" maps it. Resolve an i18n key in
  `apps/web/public/locales/ko/translation.json`, put `vars` in, and use a plural key's `_other` form.

    | In the book                       | In the call                                                                                                                                                                                                 |
    | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | `{ role: button, name: 't:a.b' }` | `role: "button", name: "<the ko message>"`                                                                                                                                                                  |
    | `{ label }`, `{ text }`           | `visibleText: "<the message or the text>"`. A placeholder does not find a field that has a label: use `role: "textbox"` and the label as `name`, and note it with `book:`                                   |
    | `{ testid: x }`                   | `selector: "[data-testid=\"x\"]"`                                                                                                                                                                           |
    | a `'*'` in `vars`                 | the whole text a `page_query` found on screen; two matches are a `fail`, as the README says. With `count: 0` there is no text to find: send the longest fixed part of the message, since a part matches too |

- **What to do with the `target`.** It is pressed, unless `do` types, clears or only looks:

    | `do`                                                                                              | Calls                                                                                                                                                                                                                                                                                                  |
    | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
    | presses: press, open, send, choose, switch, create, close, **confirm the …, confirm in / with …** | `page_query`, `page_expect { …target, enabled: true, visible: true, timeoutMs: 5000 }`, `page_click`. `enabled` alone passes while a sheet slides in or the element is off screen; when only `visible` is false, `page_scroll` to it and ask again                                                     |
    | types: `input` is there and not empty, or `do` names the value (a code read on another screen)    | `page_query`, `page_type { …target, text: <input>, clear: true }`; no `clear` for "add", nor for text that follows a picked suggestion (a mention), which it would erase                                                                                                                               |
    | clears the field (`input: ''` too)                                                                | `page_query`, `page_type { …target, text: "", clear: true }`. `bad_params` means an older Studio or `dou`: press the clear button inside the field, and with no button: `blocked`, `tool`                                                                                                              |
    | presses Enter or Escape                                                                           | `page_key { …target, key }`                                                                                                                                                                                                                                                                            |
    | only looks: check, **confirm that …**, … is shown, read, note, look at, wait for                  | `page_expect { …target, visible: true, timeoutMs: 5000 }`; nothing is pressed. To read a text `page_query` does not list, take `actual.text` of the element around it, and only then a `screenshot`. `actual.text` is cut at 120 characters: to prove how a text ends, assert `text: <its last words>` |
    | waits a stated time                                                                               | wait in the shell                                                                                                                                                                                                                                                                                      |
    | reloads or restarts the app                                                                       | `app_reload`                                                                                                                                                                                                                                                                                           |
    | scrolls                                                                                           | `page_scroll`                                                                                                                                                                                                                                                                                          |

- **Two actions in one `do`** are done in the order written. The `target` belongs to the press; for the look, use what
  `do` names, found by `page_query`.
- **Something shown for a few seconds only** (a banner, a toast): press it without the `page_query` before it.
- **A code field may send itself on the last digit**: after typing, wait up to 5 seconds. When the screen has moved on, or the next step's button is gone or `enabled: false` while the code is being checked, that button's step is done without a press. When it is `enabled: true`, press it.
- **A press that works and raises an error the scenario does not expect**: note what it says. When later steps can still be done, close it and go on, and the expectations decide; the note stays, also on a `pass`. When they cannot, the step after it ends the steps.
- **No `target`**: find the element `do` describes with `page_query`, by role and name first, and press it by its `ref`.
- **`ambiguous`**: nothing was pressed. A closing sheet may still be there: ask once
  `page_expect { …target, count: 1, timeoutMs: 5000 }`, and press when it passes. Otherwise press by `ref` the one
  candidate that `do` or `given`, with what the seed holds, describes ("the seeded group room", "the dialog's button").
  When two still fit, press none: `blocked` by `unnamed`, with the candidates in `note`.
- **`bad_target`**: something covers the element. `page_query` names the cover; wait up to 5 seconds for a toast or a
  closing sheet to go and press once more. Still covered is a `fail` that names the cover.
- **`page_query` lists only what is inside the viewport.** Before you call an element missing, `page_scroll` its
  container to both ends, and when the answer says `truncated: true`, ask again with `limit: 500`.

A step that cannot be carried out ends the steps: skip `expect`, write `expect: []` and a `note` that starts with
`step <n>:`, save the evidence, run `cleanup`. Its verdict:

| What stopped it                                                                                      | Verdict                                       |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `given` holds, and the app does not show or do what the step needs                                   | `fail`                                        |
| the element is on screen, and none of the four targets finds it alone                                | `blocked`, `unnamed`                          |
| the tool cannot do it (native picker, paste, permission prompt), or the call is refused              | `blocked`, `tool`                             |
| data the seed should hold is not there                                                               | `blocked`, `seed`                             |
| a service, a switch, a server or a build is missing                                                  | `blocked`, `env`                              |
| the app does something else, and no document says which of the two is right                          | `undefined`                                   |
| one of the skill's limits forbids it, or the person asked to leave it out                            | `skipped`                                     |
| the page is hidden, it reloaded on its own, or `page_timeout` twice ([`observed.md`](./observed.md)) | none: put Studio right, clean up, start again |
| the page went to another screen, and none of your calls did it                                       | see below                                     |

**A page that changes by itself** may be a person touching the shared window. Ask `studio_events { cursor }` with the cursor you noted. A `page` (it loaded again) or `screen` (panes, focus or window changed) event that no call of yours caused: no verdict, clean up and start again, and tell the person when it happens twice. No such event: start again once as well, since a press inside the page leaves none. The same change or reload at the same step again, with no `screen` event, is the app's: a `fail`, and that second attempt was its confirming run.

## Expectations

Ask them in order (a `count: 0` may come later, below), each on its actor's profile, and ask all of them even after one fails.

- The assertion keys go beside the target: `page_expect { profile, role, name, visible: true, timeoutMs: 5000 }`.
  `visibleText` is the target, `text` is the assertion.
- `within_ms` is the longest wait, as `timeoutMs`. Without it, use 5000. Above 5000, repeat the call with 5000 (the last
  one with the rest) until it passes or the calls add up to `within_ms`. Only the last answer is recorded.
- `ok: false`, `not_found` and `ambiguous` are all failed assertions. `ambiguous` is the book's mistake, not the app's: still a `fail`, with a `note` that starts `book: ambiguous`, names the candidates and says which of them the scenario means. When nothing else failed, skip the confirming run.
- `visible` means inside the viewport. When `actual` is `count: 1, visible: false`, `page_scroll` the element's container
  towards it and ask once more, unless the scenario is about the scroll position.
- **`count: 0` passes on anything that is not there**, so before you ask it:
    - make sure the screen it is about is drawn: something that screen always shows is `visible`;
    - when the thing is meant to go away (a toast, a dialog, a deleted row), you must have seen it: ask `visible: true, timeoutMs: 5000` for it just before the step that removes it, or right after the step that raises it when it leaves on its own. Never seen is a `fail`, and `note` says so;
    - when the thing must never appear (an error, a button this role lacks), there is nothing to see first. Ask it after the scenario's other assertions, so the app had time to show it, and record it in its place in the book's order;
    - when every assertion of the scenario is `count: 0`, it proves little. Start `note` with `book: all count 0`, name the
      sign you used, whatever the verdict: the report lists these as scenarios the book must fix.

All assertions `ok` is `pass`; any other result is `fail`.

## After it

1. **Evidence** for `fail` and `blocked` ([`record.md`](./record.md)): right after the last call of the first step or assertion that failed, before the other assertions and the cleanup.
2. **`cleanup`**, every entry, even when one of them fails. Then put back each Studio setting the scenario or a step
   changed, by the table above, also when `cleanup` does not list it. When an entry fails, say so in `note` and load the
   seed again before the next scenario.
3. **A `fail`** runs once more (not one that is only `ambiguous`), from "Before the steps", with a new `${run}`. Fails again: `fail`. Passes: `fail` with
   `flaky: true`. Cannot be judged this time: `fail`, and `note` says why. Record the first attempt and keep only its
   evidence. Never run a third.
4. **The record**: append the result to `summary.json` now, not at the end of the run.

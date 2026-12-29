# What real runs showed

Learned from running about 255 scenarios on Studio 0.8.0 in December 2026. "Code" means the current source says the
same; "run" means it was only seen in a run. Drop a line when it stops being true. On a newer Studio, recheck the "run"
lines and those that name a version the first time you meet them.

## Studio's window

- **Keep the window at least partly visible and the screen unlocked** (run). Fully covered, the page is `hidden`: sheets
  and dialogs do not finish closing, so a `count: 0` fails falsely, and a call may not answer in its 5 seconds
  (`page_timeout`). Uncover the window and start the scenario again; that attempt has no verdict and is not the
  confirming run.
- **Turn the debug button off and set the language**, once per profile, before the first scenario (code; both reload the
  page): `studio_set { key: "batch", value: [{ key: "app.debug.overlayEnabled", value: false }, { key: "app.ui.language",
value: "ko" }] }`. The button is on by default on a local or dev web and covers what is under it. Put both back at the
  end of the run, in one `batch`: the value `studio_get` gave in `app`, or `null` when it gave none. A scenario that opens
  the debug panel (Quick invite, a feature switch) needs the button: set `app.debug.overlayEnabled` to `true` before its
  `given` and to `false` after its cleanup.
- **A pane can draw the page wider than its device** (run, Studio 0.9.0): with two wide panes the page was 636 px although
  `screen.device` said `iphone-15`; with three it was 393.

## Before the first scenario

- **The local web needs the Nx project graph** (code: `apps/web/tailwind.config.js` reads the cached graph, and gets an
  empty list with only a warning when there is none). Without it styles from `libs/` are missing and buttons are drawn off
  screen. Run `npx nx show projects > /dev/null` in that checkout, then start the web; look for `error creating glob
patterns` in its output.
- **After the local backend is reset**, `app_reload`, then sign out on every profile of the run, and sign in again only the actors the scenario has signed in: the page still
  holds the old session (run).
- **Right after sign-in guest values show for a few seconds** (run). Before the first step wait on `/mypage` until the
  account's own name is `visible` and the sign-in button is gone.

## Finding and pressing

- **Press only after `page_expect` answers `enabled: true` and `visible: true`** (run).
- **A place chip ignores a press while a place switch is in progress, by design, and still answers `enabled: true`**
  (code: `PlaceChipRow.tsx`). Wait until the room list is drawn before the press. After it, read the chip's `pressed` with
  `page_query`; when it is still `false`, press once more. That is not a failure.
- **Choosing the cloud you are already in does nothing and leaves the cloud sheet open** (code: its row is disabled).
  Close the sheet with its close button and go on; the step is done.
- **Only `page_type` with `text: ""` and `clear: true` empties a field**; script Backspace does not edit (code). Studio
  0.8.0 and the `dou` of that time still refuse the empty `text` with `bad_params`.
- **A search field reads as `textbox`**, not `searchbox` (code: every text `<input>` without a `role` does).
- **`visibleText` compares only the first 120 characters of an element** (code). A fragment further into a long text is
  `not_found`. Target the element or dialog around it and assert `text`, which reads the whole text.
- **The self chat's row takes the person's own name** once they have a profile in that place (code), so
  "나와의 대화" may not be on screen. Look for the row by that name.

## Judging

- **`aria-pressed` cannot be asserted with `page_expect`**; `page_query` lists it as `pressed` (code). Read it there only
  where the scenario's `do` or `note` asks for it, and write what you read in `note`.
- **The sign-out toast cannot be read**: it shows while the page reloads (run). Judge the signed-out state instead.
- **A `count: 0` on a name the screen never has passes falsely** (code: nothing found is what it asks for). See the
  expectation rules in [`one-scenario.md`](./one-scenario.md#expectations).

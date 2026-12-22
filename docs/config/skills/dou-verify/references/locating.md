# Finding and pressing things on screen

How a hand check finds an element, presses it, moves between screens and judges the result, on every surface the
check can run on. The other references point here and do not repeat it.

## Order of preference

Find an element by the first of these that works:

1. Role and name (button "Send").
2. Label, placeholder or `aria-label`.
3. `data-testid`.
4. Visible text.
5. A snapshot reference, when the tool hands one out.
6. Coordinates, only for a reason listed under [Coordinates](#coordinates).

## Tools per surface

| Surface                                         | Read                                              | Press and type                                                                                                                           | Move to a screen                             |
| ----------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| DoU Studio page                                 | `page_query`; `page_expect` to judge              | `page_click`, `page_type` with `role` and `name`, or the `ref` `page_query` gave; else `selector` (`[data-testid="…"]`) or `visibleText` | `page_navigate` ([`routes.md`](./routes.md)) |
| Outside Studio's webview (panel, tray, OS UI)   | computer use accessibility search (`app_ax_find`) | press the element that search found                                                                                                      | —                                            |
| iOS simulator                                   | `inspect`, or `read_screen: true` on actions      | `tap` with `marker` (the element's whole label); `match_key: role` when labels repeat                                                    | `open_url` with a deep link                  |
| Virtual shell scenario                          | its scenario API ([`shell.md`](./shell.md))       | the scenario API's own calls                                                                                                             | `deeplink`                                   |
| Browser pane (only when no Studio is installed) | `find`, `read_page`                               | click by `ref`, `form_input`                                                                                                             | `navigate`                                   |

- `page_query` lists the visible elements with a `ref` (`e12`), role, accessible name (`label`, when it differs
  from the text), text, box and state (`checked`, `expanded`, `selected`, `pressed`, `disabled`, a field's `value`),
  plus a `selector` hint when the element has an `id` or `data-testid`. Read before you press, then press by role and
  name, or by the ref you just read.
- A ref stays good until its element leaves the page or the page reloads; then the call answers `stale_ref` and you
  read `page_query` again.
- The `page_*` tools work only after the person turns on the `shot` (read: `page_query`, `page_expect`) and `input`
  (press, type, `page_navigate`) areas in the profile's Agent tab. When a call answers `not_allowed`, ask the person to turn the area on.
- A debug build of Studio has no engine, so the `dou` MCP tools are off. Only there use computer use for the page,
  and even then search the accessibility tree before anything else.
- While Studio is installed, the `studio-not-browser-pane` hook refuses the browser pane for this web: the browser
  row applies only when no Studio is installed.

Targets, areas and error codes of the `page_*` tools: [`apps/cli/docs/mcp/README.md`](../../../../../apps/cli/docs/mcp/README.md).

## Moving between screens

- When the surface can open a screen by address, use it: `page_navigate` in Studio, `open_url` on the simulator,
  `deeplink` in the virtual shell, `navigate` in the browser pane. The paths and how each surface takes them are in
  [`routes.md`](./routes.md).
- Press your way to a screen only when the way there is what you are checking.

## Coordinates

Coordinates are for these cases only:

- The position is the input: cropping, maps, sliders, dragging.
- A screen we cannot name: a cross-origin iframe, a payment SDK.
- Reproducing an overlap bug.

Give the reason in one line of the report. Screenshots are for shape, colour and layout; never read a position off a
screenshot and press it.

## Judging the result

- Judge the screen's state from `page_expect` (Studio: `{ ok, actual }` for `visible`, `enabled`, `checked`,
  `expanded`, `selected`, `value`, `text` or `count`, with `timeoutMs` to wait for a change), `page_query`, the
  simulator's accessibility tree or `read_page`, not from a picture. Assert `count: 0` to check that something is
  gone.
- `page_eval` is for diagnosis only. It runs only on a local web (`localhost`, `127.0.0.1`); use it on a test
  profile.
- An element that could not be found by name and had to be pressed by coordinates goes into the report as
  `unnamed: <screen> <element>`. It is an accessibility defect.
- When more than one element matches, do not press any of them. Studio refuses on its own: the call answers
  `ambiguous` with up to 10 candidates and their refs. Pick the one you meant by its ref, narrow the role and name, or
  ask the person.

## Known limits of the Studio page tools

- `visibleText` and `selector` no longer press the first of several matches: they answer `ambiguous`, as role and
  name do. A call that relied on the first match must pick a ref from the candidates.
- The page tools do not reach inside a shadow root or an iframe, and their events are not trusted, so file pickers,
  IME composition, the clipboard and permission prompts stay out of reach.

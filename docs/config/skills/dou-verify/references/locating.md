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

| Surface                                         | Read                                              | Press and type                                                                                        | Move to a screen                  |
| ----------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------- |
| DoU Studio page                                 | `page_query`                                      | `page_click`, `page_type` with `visibleText`, or `selector` (`[data-testid="…"]`, `[aria-label="…"]`) | press the in-app link by its name |
| Outside Studio's webview (panel, tray, OS UI)   | computer use accessibility search (`app_ax_find`) | press the element that search found                                                                   | —                                 |
| iOS simulator                                   | `inspect`, or `read_screen: true` on actions      | `tap` with `marker` (the element's whole label); `match_key: role` when labels repeat                 | `open_url` with a deep link       |
| Virtual shell scenario                          | its scenario API ([`shell.md`](./shell.md))       | the scenario API's own calls                                                                          | `deeplink`                        |
| Browser pane (only when no Studio is installed) | `find`, `read_page`                               | click by `ref`, `form_input`                                                                          | `navigate`                        |

- `page_query` lists the visible elements with role, label, text and box, plus a `selector` hint when the element
  has an `id` or `data-testid`. Read before you press.
- The `page_*` tools work only after the person turns on the `shot` (read) and `input` (press and type) areas in the
  profile's Agent tab. When a call answers `not_allowed`, ask the person to turn the area on.
- A debug build of Studio has no engine, so the `dou` MCP tools are off. Only there use computer use for the page,
  and even then search the accessibility tree before anything else.
- While Studio is installed, the `studio-not-browser-pane` hook refuses the browser pane for this web: the browser
  row applies only when no Studio is installed.

Targets, areas and error codes of the `page_*` tools: [`apps/cli/docs/mcp/README.md`](../../../../../apps/cli/docs/mcp/README.md).

## Moving between screens

- When the surface can open a screen by address, use it: `open_url` on the simulator, `deeplink` in the virtual
  shell, `navigate` in the browser pane.
- Studio has no method to open a screen by address yet. Find the in-app link or menu item in the order above and
  press it.
- Press your way to a screen only when the way there is what you are checking.

## Coordinates

Coordinates are for these cases only:

- The position is the input: cropping, maps, sliders, dragging.
- A screen we cannot name: a cross-origin iframe, a payment SDK.
- Reproducing an overlap bug.

Give the reason in one line of the report. Screenshots are for shape, colour and layout; never read a position off a
screenshot and press it.

## Judging the result

- Judge the screen's state from `page_query`, the simulator's accessibility tree or `read_page`, not from a picture.
- `page_eval` is for diagnosis only. It runs only on a local web (`localhost`, `127.0.0.1`); use it on a test
  profile.
- An element that could not be found by name and had to be pressed by coordinates goes into the report as
  `unnamed: <screen> <element>`. It is an accessibility defect.
- When more than one element matches, do not press any of them: narrow it with `selector`, or ask the person.

## Known limits of the Studio page tools

- `visibleText` does not fail when several elements match: it presses the first one it finds (exact matches before
  partial ones). Read the screen with `page_query` first; when the same text shows more than once, press by
  `selector`.
- The page tools name an element from `aria-label`, then `placeholder`, `title` and `alt`, and nothing else. A field
  named only by `aria-labelledby` or `<label for>` cannot be found by `visibleText`; use `selector`.

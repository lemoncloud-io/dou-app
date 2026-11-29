# Block notes

What each desktop screen block is for and which props need more than their name and type to use correctly.

## page

- `PageShell`: a full-height page with a header bar (back button, `h1` title, optional `actions`) over a
  centred, scrolling `main` at `max-w-2xl`. `onBack` runs from the back button; `backLabel` is its text.
  `contentClassName` is merged onto `main`.

## skeleton

- `ShellSkeleton`: the chat frame while it boots — the cloud rail, the nav rail, the sidebar and a message
  column. Its rails are `w-rail`, so they line up with the real ones. `label` names the `role="status"`.
- `PageSkeleton`: a `PageShell`-shaped header and three cards, for a page that is not the chat frame.
  `label` names the `role="status"`; `data-page-skeleton` marks it.

## feedback

- `Toaster`: renders the ui-kit toast queue as top capsules. An error (`destructive`) stays until it is
  closed and gets a close button named `closeLabel`; `regionLabel` names the viewport. A toast that is an
  error or has an action, first shown while a modal has set `pointer-events: none` on `body`, raises the
  viewport from `z-toast` to `z-alert` so it can be read and clicked over the dialog.
- `ErrorScreen`: a centred card with `title`, `body` and one button (`actionLabel`, `onAction`). It does not
  catch anything; an error boundary renders it.

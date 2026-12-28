# Create and edit frames — the chrome every create flow and edit form is drawn in

Three presentational pieces in `app/ui/components`, drawn by several features and imported by direct
path. None of them calls a repository; the screen that mounts one owns the state and the writes.

| Piece            | What it is                                         | Used by                                                                                        |
| ---------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `StepFlowDialog` | a full-screen dialog that shows one step at a time | `CreatePlaceDialog`, `CreateChannelDialog`, `PlaceProfileCreateDialog`, `AddCloudFlowHost`     |
| `PhotoField`     | an avatar that opens the photo sheet               | the three step flows and the four edit screens                                                 |
| `EditScreen`     | an edit form's chrome, as a page or a dialog       | `PlaceEditPage`, `ProfileEditPage`, `CloudEditPage`, `UpdateChannelDialog`, `PlaceProfileForm` |

## `StepFlowDialog`

`StepFlowDialog` takes the current step as data — heading, description, body, a primary action,
an optional secondary one, an optional `progress` and an optional `onBack` — and draws the rest:

- The top bar shows `index/total` over `WizardProgress` when the step has `progress`. Its left slot is
  a back arrow when the step has `onBack`, otherwise a close (X) unless `closable` is false. Esc and
  the overlay follow the same rule: back when there is one, otherwise the exit.
- The primary action is one `FloatingButton`; it shows its loading state and everything is disabled
  while `busy`. After a press it stays disabled for 300 ms: the button sits in the same place on every
  step, so without the hold a double tap on "Next" lands on the next step's "Create". The secondary
  action is a ghost button under it (the "Maybe later" slot) and is hidden while the keyboard is up,
  when the primary floats just above the keyboard. The hold covers it too.
- Leaving asks through an `AlertDialog` only when the caller says the flow is `dirty` and passes
  `exit` copy; otherwise close calls `onExit` at once.
- A step change slides the new step in from the right when its `order` is higher and from the left
  when it is lower, on the design system's `duration-base` / `ease-standard` tokens, and does not
  animate under reduced motion.
- An inline notice (the caller's error or success line) sits above the primary button.

## `PhotoField`

`PhotoField` takes the saved photo (`current`, an `AvatarRef`) and the unsaved edit (`change`, an
`AvatarChange`: a picked photo, `null` to clear, `undefined` for untouched) and shows the result. A tap
opens a bottom sheet with "Choose from album", "Take a photo" and — when a photo shows — "Remove
photo". Removing the saved photo hands back `null`; removing one that was only picked hands back
`undefined`, so nothing is left to save. The field never uploads: the save does
([avatars](../../../../libs/core/data/docs/uploads/avatars.md)). `readOnly` drops the tap, the sheet and the inputs. Picking goes through
`usePickImage` (`app/hooks`), which owns two hidden inputs: the album one and a camera one with
`capture="environment"`. The camera goes through the shared
[permission guide](../feature/permissions/README.md), because a WebView without the permission ignores
a capture input silently; the guide offers the album instead. If the answer comes after the tap that
asked has worn off (about 0.8 s), the click would no longer count as a user gesture, so the field
toasts "Tap again".
The input is cleared only once the picked file has been read, whether or not the read worked, so the same
file can be picked again. A newer pick made during a read stays in the input.
A failed pick calls `onError` with what went wrong: `tooLarge` for a file over 10 MB, `unreadable` for one that
could not be decoded. A failed read that a newer pick has replaced is logged but not reported. The caller turns it into text with `pickImageErrorKey` (`app/utils`), which takes the screen's
own size message and gives every screen the same `photoSheet.readError` for the other case.

## `EditScreen`

`EditScreen` draws a `ModalTopBar` with back on the left and a text Done on the right. Done is
the only save: it is disabled until the caller's `canSubmit`, and shows a spinner while `saving`.
Back asks through an `AlertDialog` when the caller is `dirty` and passed `exit` copy. `container`
picks the shell: `page` is a `KeyboardAwareLayout` screen for a routed page, `dialog` a slide-up
full-screen dialog. It uses `ModalTopBar` rather than the app's `PageHeader` so that the dialog
container works where there is no router above it.

`onSubmit` resolves to whether the save went through. On `true` the frame itself leaves, by `onSaved`
or else `onLeave`; the screen must not navigate on its own after a save, because its values still
differ from what it opened with and the frame would ask about them.

As a `page` it also asks when the back did not come from its own button — Android's device back, the
edge swipe, the browser's back. All of them reach the router as a history pop, so the frame holds the
pop with the router's blocker while there is a change or a save in flight, instead of teaching each
gesture about forms. Leave lets the same pop through, so it goes back exactly one screen; keep drops
it and the input stays. During a save the pop is dropped without asking. The keep button comes first in
the question because a second device back presses the first button of an open alert dialog. A push is
not held: a notification that opens another screen still opens it. As a `dialog` the shared back handler closes
the top overlay, which lands on the same question.

- The held pop has already happened in the browser and is undone, so the address flickers for a frame;
  in an iOS web view, whose swipe is drawn by the system, the slide finishes and the previous screen
  shows for about 0.4 seconds before the form returns with the question (iOS 26.0 simulator).
- A rewind the app starts (`useStackNavigate`: a tapped notification that leads to another place) is a pop
  too, but not the reader going back. It is let through without a question, by `isAppRewindLanding`
  ([history stack rules](./history-stack-rules.md)). Holding it would undo the rewind after the new
  screen was already asked for, and leave the address on one screen and the page on another.

## Specs

Each frame has a spec beside it: `StepFlowDialog.test.tsx`, `PhotoField.test.tsx`,
`EditScreen.test.tsx`. A test that drives a step flow has to let the 300 ms hold pass between presses.
`WizardProgress`, the bar the step frame and the setup wizard both draw, sits in the same folder.

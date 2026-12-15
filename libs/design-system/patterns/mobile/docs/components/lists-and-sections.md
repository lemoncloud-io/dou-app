# Lists and sections

## Rows

- `ListRow`: one component for room-settings and menu rows; it is a button only when `onClick` is set, and extra
  props pass through to the root. `subtitleIcon` is a small glyph leading the subtitle in its own colour, for what
  the line is when it is not what it usually is (a pencil for an unsent draft instead of the last message). A glyph,
  not a coloured word, keeps the row's only colour for what needs attention (the unread badge) and leaves the line's
  width to the text. It shows even without a subtitle.
- `ManageChannelItem`: the selection area and the pin are separate controls, so tapping the pin never changes the
  selection. `selectable={false}` drops the checkbox and shifts the content into its place; it is used for the self
  chat, which can be neither deleted nor left. The whole selection area is the checkbox control and the inner
  `Checkbox` is a visual indicator.
- `SelectableUserItem` and `SelectedAvatarRow`: the whole row is the single accessible checkbox. The selected row keeps
  an exiting avatar mounted just long enough to play its exit; the duration constant must match the CSS
  `duration-*` class, and pending timers are cleared on unmount.
- `NotificationRow` and `RoomFileRow` hold one gesture: a held press fires `onLongPress` after 500ms
  (`NOTIFICATION_LONG_PRESS_MS`, `ROOM_FILE_LONG_PRESS_MS`) and the click that ends it is swallowed, including when the
  host has switched the row into selection mode meanwhile, so the same press does not pick and unpick. A finger
  resting on the position bar is aiming a seek, not asking for selection mode. In selection mode the whole row is one
  checkbox.
- `RoomFileRow` serves audio, files and links; only the leading slot differs.
- `MonthGroupHeader` is a heading so a screen-reader user can jump month to month; `sticky` needs its own ground so
  rows sliding under it do not show through.

## Swipe actions

- `SwipeActionRow` uses the same touch model as `PullToRefresh` for the same reasons (native listeners, the touch
  followed on the element it landed on, a shared slop; see [shell](./shell.md)). A mostly vertical touch is a scroll
  and is left alone for its whole life; a pull-to-refresh above abandons a sideways one, so the two never both claim
  a touch.
- Which side is open is the host's (`open`, `onOpenChange`), so it can keep one row open at a time. Three touches
  close an open row without running anything: a tap on the content (not passed on), a scroll that starts on it, and a
  touch elsewhere. The click that last touch would become is swallowed too, so a tap meant to put the row away does
  not also press whatever it landed on.
- `onReveal` fires once per crossing of the point where letting go would open a side, never on the way back (a haptic
  hook). Trailing actions are ordered from the content's edge so the last sits at the screen edge, where a
  destructive action belongs.
- Each action is a 40px circle holding its icon, with its label under it, in a 72px slot
  (`SWIPE_ACTION_WIDTH`). `tone`: `accent` for a change to the row's own standing (pin) — `primary` at 18% with
  `primary-ink`; `neutral` for a reversible setting — `muted` with `foreground`; `destructive` for a way out (leave,
  delete) — `destructive` at 12% with a `destructive` icon and label. An action's `onSelect` runs after the row has
  asked to close, unless the action sets `keepsOpen` (a leave that waits for a confirmation keeps its row open
  behind the dialog).
- `held` freezes an open row: no gesture, and neither a touch elsewhere nor a tap on the content closes it. The host
  sets it while a dialog an action opened is up, since a tap on that dialog is a touch elsewhere.
- `dismissed` plays the row's exit: the content slides off to the left (`fast`, `standard`) while the actions fade,
  then the row's height collapses (`base`, `emphasized`), and `onDismissed` fires. The slide and the collapse never
  overlap. Under reduced motion `onDismissed` fires at once.

### Motion

The decision and its alternatives are [ADR-0429](../../../../../../docs/adr/0429-a-swipe-release-springs-from-the-finger-velocity-on-sampled-keyframes.md).
The pure parts are in `src/list/swipePhysics.ts`:

- `resolveSwipeOffset`: 1:1 up to the side's width, then a rubber band that tends to `SWIPE_RUBBER_LIMIT` (48px)
  more. A side with no actions does not move.
- `resolveSwipeRelease(offset, leading, trailing, velocity)`: past `SWIPE_FLICK_VELOCITY` (0.45px/ms) the
  direction alone decides; slower, the position `SWIPE_PROJECTION_MS` (120ms) ahead must be past half the width.
- `swipeVelocity`: over the last 100ms of samples; zero when the finger rested 60ms before letting go or the
  samples span under 10ms.
- `swipeRevealFrame`: where an action sits and how large and opaque it is for an open distance. Actions spread
  with the open distance and grow from 55% to full size, the one at the screen edge first
  (`SWIPE_REVEAL_STAGGER`); under reduced motion they only fade.

The row draws by writing `transform` and `opacity` itself, never through React state, so a drag re-renders
nothing. On release it settles with [`springTrajectory`](./motion.md#springtrajectory) from the release velocity
(`SWIPE_SPRING`: stiffness 420, damping 36): one set of keyframes for the content and every action, all played
together. Opening may pass the width and come back; closing stops at zero, and a flick toward a side with no
actions does not move the row. A touch during the spring takes the row from where it is drawn; if it ends
as a tap or a scroll, the row springs back to where it rests. Under reduced motion the row snaps.

## Sections

- `SectionHeader`: `count` renders in the title's own colour (the accent green it once used is gone). With `onClick`,
  the title and count are one `<button>` named "title count" that fills the row up to `actions`, which sit outside
  it, so their clicks never reach `onClick`; `expanded` sets its `aria-expanded`.
- `CollapsibleSection`: the title button toggles as well as the chevron, whose 24px glyph has a 44px tap area.
  `description` and `footer` sit outside the collapsing region and stay visible when collapsed (the cloud switcher
  relies on this). Expanding mounts the body at once; collapsing keeps it mounted through the height transition and
  then unmounts it, so nested rows unregister their sync while hidden. The unmount waits for this wrapper's own
  height transition and ignores ones bubbling up from child rows. Height animates through a `0fr` to `1fr` grid row.
  The section is `shrink-0` since it is a flex item in scrolling columns whose `overflow-hidden` body invites
  engines to disagree on min-size; a list section never shrinks, so a long list overflows the scroller instead of
  being clipped. It works controlled (`open`) or uncontrolled (`defaultOpen`, default open).
- `GroupLabel` is the small muted label above a settings list; `SectionHeader` is the larger bold list title.
- `InfoField`: a read-only label and value that looks like a form field. A missing value means the caller leaves the
  field out, never a dash, so the screen does not state a fact the server did not send.
- `RoomFilesSummary`: `loading` draws placeholder bars for the counts, because `0` would say the room has none.
  Every cell shares one neutral tile; the design's navy audio cell was dropped on purpose, so no kind stands out.

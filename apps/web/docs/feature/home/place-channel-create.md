# place-channel-create — opening a new place or group room

Two full-screen step flows, raised from the two `＋` entries on home: one creates a **place** (a site)
and one creates a **group room** (a channel with `stereo: 'private'`). They share a frame —
`StepFlowDialog`: a progress bar, one centred question per step, one floating primary button — and
differ in their steps, the API they call, and where they send you afterwards. A name field's done
key closes the keyboard and does not advance; the floating button does (see
[shell/return-key](../../shell/return-key.md)).

Creating a place profile is a different subject and lives in [place-profile](./place-profile.md);
this document is about creating the place or the room itself.

## The rules

1. **Creation is owner-only and cloud-only.** Both entries appear only on a cloud you own. The relay
   and an invited cloud never show them. The server is the real authority; this gating is UX, so a
   user is not walked into a refusal.
2. **Success means arrival.** Creating and staying on home is not finishing. A new place is switched
   to; a new room is navigated into. The move is part of the action, not a follow-up.
3. **A cap hides nothing.** The `＋` stays visible at the cap and the attempt explains itself. A
   missing button answers "why is it gone"; a refused tap answers "why can't I".
4. **The caps live in one file.** `apps/web/src/app/utils/consts.ts` is the single source, and no
   hook or component re-declares the numbers.

## The caps

| Constant                 | Value | Applies to                   |
| ------------------------ | ----- | ---------------------------- |
| `MAX_PLACES`             | 5     | places per owned cloud       |
| `MAX_CHANNELS_PER_PLACE` | 100   | group rooms in one place     |
| `GUEST_MAX_CHANNELS`     | 3     | channels for a guest account |

Dev-class builds (`isDevBuild()`, `VITE_ENV` of `DEV` or `LOCAL`) skip **both** cap checks so
testers can seed freely. The PRO gate is not skipped with them.

```bash
grep -rn "MAX_PLACES\|MAX_CHANNELS_PER_PLACE\|GUEST_MAX_CHANNELS" --include='*.ts' --include='*.tsx' apps/web/src
```

## Gating — who decides what, and where

Ownership is derived in `HomePage`, not in `useUserPermissions`. The permissions hook has no cloud
catalog and cannot see the relay exception, so the decision sits where the cloud context already is:

A cloud is mine when it is neither the relay nor an invited one, and the place entry additionally
requires `permissions.canCreatePlace`.

`cloudType` is only ever `'invited' | 'owner'` — the relay is a separate id, not a type — so a cloud
that is neither the relay nor invited is one I own.

Home's `＋` sits at the end of the tab row (`ChannelCreateMenu`). In a cloud it is a popover that
offers `1:1 대화` to any member of the place — to the member picker — and `그룹방 만들기` to the
owner, so an invited member's `＋` holds the 1:1 entry alone. The relay has no group rooms, so its
`＋` offers no group entry at all, not even as an upsell: it is one button straight to the
phone-number contact form for a 1:1. See [dm-and-self-chat.md](../channels/dm-and-self-chat.md) § Mobile lists
a cloud's 1:1s in a section of their own, and starts them too.

### What each tap does

`handleCreatePlace`, in order:

1. Not `canAddPlace` → `homePage.cannotCreatePlace` toast.
2. At `MAX_PLACES` → `PlaceLimitDialog`.
3. Otherwise → `CreatePlaceDialog`.

`handleCreateGroup`, in order:

1. No active place → `homePage.selectPlaceFirst` toast. A room belongs to the active place, and
   `useChannelMutations` falls back to an empty `sid` when there is none — so the write would
   succeed into a scope no list reads, rather than failing where anyone could see it. The Chat
   section does not render without a selected place, so nothing reaches this from the UI today; it
   is the fallback, not a reachable path, that makes the check worth having.
2. At `MAX_CHANNELS_PER_PLACE` → `homePage.channelLimitReached` toast.
3. Free tier → `SubscriptionRequiredDialog`. Otherwise → `CreateChannelDialog`.

**`CreateChannelDialog` outlives the section that opened it.** It is mounted unconditionally, so a
place disappearing mid-flow — a cloud switch, a deleted place, revoked access — would leave a filled
form pointed at the same empty `sid`. Home closes the dialog and raises the same toast when the
active place goes away while it is open.

`PlaceLimitDialog` is a dialog rather than a toast because there are two ways out of the cap and
both are actions: free a slot (open the active place's settings hub) or get another cloud (raise the
subscribe flow). `onManagePlaces` is omitted when no place is active, and the action renders disabled
rather than navigating nowhere. It is built on the shared `Dialog` rather than the kit's `AlertDialog`
composite: the design has a close (X) button, and an alert dialog deliberately has no dismiss
affordance. Both actions close it first, since each one leaves the screen or mounts its own dialogs
and an overlay left open would sit on top of them.

## The two overlays

Both live in `features/home/components/` and hold their own stage and submit state; the frame, the
photo control and the friends list are shared pieces under `features/onboarding/`
([shell/create-and-edit-frames.md](../../shell/create-and-edit-frames.md)).

| Overlay               | Steps                                                               | Request                                                           |
| --------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `CreatePlaceDialog`   | name → photo and description → my profile → done → first group room | `createPlace`, the site switch, then the profile save             |
| `CreateChannelDialog` | name → photo and description → invite friends → done                | `channel.create`, then `channel.update` for photo and description |

Shared behaviour:

- **The name is the only required input.** `TextField` with `maxLength={20}` and
  `enforceMaxLength={false}`, so going over shows `21/20` and an error instead of silently truncating;
  the name step's `Next` is disabled until the name is valid. Photo and description are optional. The
  description is cut at its cap as it is typed (100 for a place, 250 for a room) and sent trimmed, or
  not sent when empty.
- **The photo goes through `PhotoField`**: a tap on the avatar opens a sheet with album, camera and,
  once a photo is picked, remove. The file passes `prepareImage(file, AVATAR_IMAGE)` behind the 10MB
  webp/png/jpeg check in `usePickImage`.
- **The top bar shows where you are.** `1/3` … `3/3` over a linear progress bar on the input steps, a
  back arrow on every step that has a previous one, a close (X) otherwise. The done step has no
  progress.
- **Leaving asks only when something has been typed or picked**, and only before the thing exists:
  an `AlertDialog` guards the input steps; after the place or room is created there is nothing to
  lose and close just closes.
- **A failure leaves the flow on the step that failed**, with an error notice above the primary
  button and the button re-enabled.
- **Step changes slide** in from the side they come from, with the design system's motion tokens,
  and do not animate under reduced motion.

### Creating a place

The second step's primary button creates the place, switches to it, and moves on to the creator's
profile there. The overlay calls the place repository's `createPlace` directly (through
`useRuntimeRepositories`) with `name`, `thumbnail` and `desc`: the shared `useCreatePlace` hook takes
a name and a thumbnail only, and the description would be dropped on the way.

**The profile step follows the switch.** The order is fixed by the server, not chosen:

- A profile is stored on the site the session is on; the site a request names is ignored. So the
  profile can only be written after the switch — written before it, it lands on the place the owner
  was in before.
- `place.create` makes no profile row for its creator, and `profile.set` only updates, so the first
  save answers 404. The profile repository answers that by sending `profile.get-mine` (which creates
  the row) and saving again — measured end to end against the server. Without that recovery this step
  cannot work at all, which is why an earlier attempt at it was reverted.

The profile step (`usePlaceProfileStep`, shared with `PlaceProfileCreateDialog`) can be skipped with
`Maybe later`: the place already exists, and a place without a profile is picked up later by the
missing-profile prompts ([place-profile](./place-profile.md)). A failed save stays on the step with
its error; the owner retries or skips.

The done step offers `Create first group room`, which swaps the overlay for `CreateChannelDialog` in
the place just entered, or `Maybe later`, which closes onto the new place's home.

Create and switch are separate calls. If the create succeeds and the switch fails, the overlay stays
on the second step with the error and remembers the new place; the retry repeats only the switch.
Without that, a second tap made a second place. While the overlay remembers a place, the step's back
button, photo and description are locked and closing asks nothing, because the place already exists
and a further edit would not be sent.

### Creating a group room

Nothing is sent until the invite step's primary button. It calls `createChannel` once with
`stereo: 'private'`, the name and the picked friends as `userIds`; the button reads
`Create group room` or `Create group room with N`. The create request stores the name, the kind and
the members only, so a photo or description is saved with a second request, `updateChannel` on the
room just made. A picked photo is uploaded before the create: when the upload fails no room is made,
and the step stays with the error, the input and the photo. The second request reuses that upload. If that second request fails the room still exists: the overlay closes, the app
enters the room and a toast says the photo and description were not saved. The friends list is
`useNewRoomFriends`: the people the invite screen would offer for the active place, read through the
same invite-candidates hook before any room exists. Up to 99 can be picked, and a tap past that shows the invite limit toast; an empty place shows the
flow's own empty copy and the room is created without invitees.

The done step's `Start chatting` closes the overlay and then navigates into the room, in that order
(rule 2: the room is the destination, and the full-screen dialog must be gone before the room slides
in). Closing the done step any other way leaves the room in the list.

### Layout under the keyboard

**The step keeps its whole layout while a field has focus; it scrolls instead of folding.** The
heading, description and photo stay where they are, and the scroller above the docked button is what
gives way: `KeyboardSafeAreaSpacer` grows by `--keyboard-height`, the scroller shrinks to the band
left above the button, and the focus auto-scroll
([chrome-and-focus-notes.md](../../shell/chrome-and-focus-notes.md#useautoscrollonfocus-the-readable-band))
moves the field into that band. While the keyboard is up (`useKeyboardOpen`) the primary button drops
its panel and floats over the content just above the keyboard: its wrapper leaves the flow
(`absolute`, `bottom` set to the same `keyboardSafeBottom` the spacer below uses), the panel turns
transparent and loses its shadow, the secondary `Maybe later` is hidden, and the scroller takes
`pb-16` and the step body a shorter `pb-4`, so its end clears the button without the resting 40 px
bottom padding stacked on top. The wrapper is the dialog's `data-chrome-overlay="bottom"`, so the
focus auto-scroll keeps the field above the button rather than behind it. A notice sits in the same
wrapper, above the button, so it floats with it.

**The safe-area insets belong to the children, not the dialog.** The slide-up variant bakes in top
and bottom padding, and both are zeroed inline on the dialog. The top bar carries the status-bar inset
itself, so the whole band sits inside its translucent, blurred surface instead of an opaque strip above
it. At the bottom, `KeyboardSafeAreaSpacer` already reserves the larger of the home-indicator inset and
the keyboard height, so keeping the dialog's padding too would apply the inset twice and float the
button a full inset above the keyboard. The padding is zeroed inline rather than with `pt-0`/`pb-0`
classes because those safe-area keys are custom spacing that class merging does not recognise: both
classes would survive and utility order would pick the winner.

`useCreateChannel` is an app-level hook (`features/channels/hooks`), not home's. The onboarding
wizard still creates its place through `useCreatePlace` (`app/hooks`), which carries no description.

## Notes for implementers and tests

- `PlaceProfileCreateDialog` exposes a `dismissible` flag: `false` removes the X and `Maybe later`
  and blocks esc/overlay dismissal on its profile step. The cloud invite passes `false` until a save
  fails. The place overlay's own profile step is always skippable.
- The primary button has no accessible name while it is loading; a test asserts it by its disabled
  state then.
- Cap behaviour differs between build classes. A cap test has to pin `isDevBuild()`, or it passes
  locally and proves nothing.

## Further reading

- [README](./README.md) — the sections these entries hang off, and the popover copy per mode
- [place](../place/README.md) — what a place is once it exists, and its settings hub
- [channels](../channels/README.md) — the room you land in
- [subscription](../subscription/README.md) — the PRO gate and the upsell dialogs

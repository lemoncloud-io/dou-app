# onboarding — the two first-run screens

`apps/web/src/app/features/onboarding` owns the two screens a person sees before they have anything
of their own: the **first-run carousel** that introduces the app, and the **setup wizard** that names
a cloud, a place and a profile after a subscription clears. They share a directory and nothing else
— different mount points, different copy sources, different progress indicators.

It also holds the three **shared frames** the app's create and edit screens are built on
([below](#shared-create-and-edit-frames)). They live here because the wizard's progress bar is where
they started; the screens that use them belong to home, place, channels and mypage.

The feature holds no session and no repository. The wizard calls app-level hooks
(`useCreatePlace`, `useSetMyPlaceProfile`, `useUpdateCloudProfile`) and the carousel calls nothing at
all; whether the carousel is shown is decided outside this feature, by
[`useOnboarding()`](../../../src/app/hooks/useOnboarding.ts).

## Layout

Nine components, three hooks, one page and one route. There is no constant file holding the carousel
's copy. `types/steps.ts` declares
`OnboardingStep` (`id`, `title`, `description`, `image`) and stops there —
`useOnboardingSteps()` builds the four steps at render time.

## Responsibilities

**In** — the carousel's slides, swipe and step position; the wizard's three steps, their commit
order and their draft state; the wizard's route.

**Out** —

- **Whether the carousel opens.** `useOnboarding()` in `app/hooks/` reads the flag, and `HomePage`
  mounts the modal. This feature exports a controlled component and takes `open` as a prop.
- **The flag's storage.** `ui.onboardingCompleted` is a registry key in
  [`@chatic/config`](../../../../../libs/foundation/config/README.md).
- **Creating the cloud, place and profile.** The wizard calls `app/hooks/` mutations; the writes
  belong to [`@chatic/data-*`](../../../../../libs/core/data/README.md) through `runtime.data`.
- **Place profile editing after first run.** That is [home](../home/README.md)'s overlay.

## The shared contract

### First-run state is one config key, and its polarity flips twice

The stored value is `ui.onboardingCompleted` — **true means the carousel is done**. What the screens
read is `isFirstRun`, its negation. Between the two there is a second inversion nobody expects, so
both places that touch it are worth knowing together.

| Where                                                                               | Reads/writes                          | Polarity                             |
| ----------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------ |
| [`app/hooks/useOnboarding.ts`](../../../src/app/hooks/useOnboarding.ts)             | `config` key `ui.onboardingCompleted` | `isFirstRun = !onboardingCompleted`  |
| [`app/runtime/PreferenceLoader.tsx`](../../../src/app/runtime/PreferenceLoader.tsx) | legacy bridge key `isFirstRun`        | decoded by negating the bridge value |

The legacy read exists for an install whose answer was stored by an app from before the config bag:
that app kept it only in the old `isFirstRun` preference, which a later app never moves into the bag.
Writes always go to the bag (`SaveConfigValue`).

`completeOnboarding()` and `resetOnboarding()` write with `{ lane: 'shell' }`. The lane is not
decoration — `local` sits below a native-hydrated shell value in the lane order, so a `local` write
is accepted and then silently shadowed on the next boot.

### Three things read the flag, and one of them is not a screen

Three things read it through `useOnboarding()`: `HomePage`, which mounts the carousel with it;
`SettingsPage`, which resets it; and `InviteEntryGate`.

[`InviteEntryGate`](../../../src/app/routes/InviteEntryGate.tsx) is the one that surprises people. It
guards the root path and forwards `/?provider=invite&…` to the accept page, but **while `isFirstRun`
is true it holds that redirect** so the carousel stays in front. It holds the redirect rather than
the accept screen on purpose: home leaves the query string alone, so finishing the carousel
re-renders the gate and the invite proceeds from there. Completing onboarding is therefore a
navigation event for a person who arrived on an invite link, and breaking the flag breaks invite
landing, not just the tour.

The wizard is deliberately absent from that diagram. It does not read or write the flag, and
finishing it does not mark onboarding complete.

### Copy comes from two different places

- **Carousel** — `useOnboardingSteps()` builds the four steps from `onboarding.steps.*` in the
  locale files; only the image pick (from `@chatic/assets`) still branches on `i18n.language`. Two
  numbers in slide 1 are interpolated from `MAX_PLACES` and `MAX_CHANNELS_PER_PLACE` rather than written into the sentence,
  because the slide is a promise about what the app allows and it kept promising the old limits after
  they moved. The 100 in slide 3 stays a literal: the room cap (`MAX_ROOM_MEMBERS`) is private to the
  channel invite page, which is the only thing that enforces it.
- **Wizard** — every string is a `setupWizard.*` key in
  `apps/web/public/locales/{ko,en}/translation.json`.

Only the buttons are shared with i18n on the carousel side (`onboarding.prev` / `next` / `done`).

### The carousel's track is sized by percentage

The sliding track is `totalSteps` frames wide, each step is `100 / totalSteps` of the track, and an advance
moves by that same fraction (plus the drag offset in pixels). Steps used to be sized in viewport units,
which is only the same as the column while the column happens to be the viewport: on any device past the
width cap each step was wider than the frame holding it, so the next step bled in at the edge. Percentages
of the track hold at every width. The step count is passed in from the steps the screen actually shows
(`useOnboardingSteps`) instead of a module constant, so there is one copy of the list.

### The wizard commits step by step

`SetupWizardPage` does not batch. Step 1 renames the selected cloud, step 2 creates a place, step 3
sets the profile for that place — each one awaits its mutation before the step advances, because the
steps depend on each other (the profile is a profile _of_ the place made a moment earlier). A failure
therefore leaves the earlier steps done, and a retry resumes where it stopped.

Step 2 **switches into the place it creates** before advancing, and step 3 writes the profile from
inside it. That order is forced by the server: `profile.set` stores the profile on the site the
session is on and ignores any site the request names, so a profile for the new place can only be
written once the session is there. Before the switch was added, step 3 overwrote the profile of
whatever place was active before the wizard ran. Creating and switching are two server calls; when
the create succeeds and the switch fails, step 2 stays put and its retry repeats only the switch, so
no second place is made. Going back from step 3 and committing step 2 again does create another place
— the wizard does not treat that as a retry.

Step 1 has no photo field. `CloudModel` carries no image on the server, so there is nowhere to put
one; `i18n.test.ts` asserts that `setupWizard.cloud.photoLabel` stays undefined in both locales so
nobody adds the label back without adding the field.

Step 1 also has no close button. The subscription is already paid for and the cloud needs a name
before anything can be created in it; steps 2 and 3 can be closed out to home.

### Shared create and edit frames

Three presentational pieces, used by other features by direct path (the barrel does not export
them). None of them calls a repository; the screen that mounts one owns the state and the writes.

| Piece            | What it is                                         | Used by                                                                       |
| ---------------- | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| `StepFlowDialog` | a full-screen dialog that shows one step at a time | `CreatePlaceDialog`, `CreateChannelDialog`, `PlaceProfileCreateDialog`        |
| `PhotoField`     | an avatar that opens the photo sheet               | the three step flows and the four edit screens                                |
| `EditScreen`     | an edit form's chrome, as a page or a dialog       | `PlaceEditPage`, `ProfileEditPage`, `UpdateChannelDialog`, `PlaceProfileForm` |

**`StepFlowDialog`** takes the current step as data — heading, description, body, a primary action,
an optional secondary one, an optional `progress` and an optional `onBack` — and draws the rest:

- The top bar shows `index/total` over `WizardProgress` when the step has `progress`. Its left slot is
  a back arrow when the step has `onBack`, otherwise a close (X) unless `closable` is false. Esc and
  the overlay follow the same rule: back when there is one, otherwise the exit.
- The primary action is one `FloatingButton`; it shows its loading state and everything is disabled
  while `busy`. After a press it stays disabled for 300 ms: the button sits in the same place on every
  step, so without the hold a double tap on "Next" lands on the next step's "Create". The secondary action is a ghost button under it (the "Maybe later" slot) and is
  hidden while the keyboard is up, when the primary floats just above the keyboard.
- Leaving asks through an `AlertDialog` only when the caller says the flow is `dirty` and passes
  `exit` copy; otherwise close calls `onExit` at once.
- A step change slides the new step in from the right when its `order` is higher and from the left
  when it is lower, on the design system's `duration-base` / `ease-standard` tokens, and does not
  animate under reduced motion.
- An inline notice (the caller's error or success line) sits above the primary button.

**`PhotoField`** shows a `ProfileAvatar`; a tap opens a bottom sheet with "Choose from album",
"Take a photo" and — when there is a photo and `removable` is not false — "Remove photo", which
hands back `''`. `readOnly` drops the tap, the sheet and the inputs. Picking goes through
`usePickImage` (`app/hooks`), which owns two hidden inputs: the album one and a camera one with
`capture="environment"`. Where the host reports a camera permission, the camera input is clicked
only once access is granted: a WebView without the permission ignores a capture input silently. If
the permission prompt outlives the tap that asked (about 0.8 s), the click would no longer count as a
user gesture, so the field toasts "Tap again" instead; a refusal toasts that camera access is needed.

**`EditScreen`** draws a `ModalTopBar` with back on the left and a text Done on the right. Done is
the only save: it is disabled until the caller's `canSubmit`, and shows a spinner while `saving`.
Back asks through an `AlertDialog` when the caller is `dirty` and passed `exit` copy. `container`
picks the shell: `page` is a `KeyboardAwareLayout` screen for a routed page, `dialog` a slide-up
full-screen dialog. It uses `ModalTopBar` rather than the app's `PageHeader` so that the dialog
container works where there is no router above it.

`hooks/useNewRoomFriends` is the friends list for a room that does not exist yet: it reads the
active place's invite candidates through channels' hooks and resolves their names and photos.

## Usage

The barrel exports exactly two symbols: `OnboardingModal`, which `HomePage` renders as a controlled
dialog with `isFirstRun` and `completeOnboarding` from the hook, and `OnboardingRoutes`, mounted lazily
under `onboarding/*`.

`onComplete` fires on the last step's DONE, on SKIP, and on any dismissal of the dialog — the modal
routes all three through the same prop, so there is no "skipped" state distinct from "completed".

### What not to do

- **Do not read the config key directly from a screen.** Go through `useOnboarding()`; it owns the
  negation and the lane, and a direct `runtime.settings.set('ui.onboardingCompleted', …)` without
  `{ lane: 'shell' }` is the bug that reads as "onboarding comes back after a restart".
- **Do not reuse `StepIndicator` for the wizard, or `WizardProgress` for the carousel.** They encode
  different navigation models. The carousel's dots are unconnected and only the current one is
  filled, because any slide is reachable by swipe. `WizardProgress` is one linear bar
  (`role="progressbar"`) that fills up to the current step, because the steps are a sequence and you
  cannot skip ahead. The wizard and `StepFlowDialog` both draw it.
- **Do not add a slide by adding a constant.** `useOnboardingNavigation(totalSteps)` counts the list
  `useOnboardingSteps()` returns. The module constant that used to answer this carried a second,
  Korean-only copy of every string that nothing rendered.
- **Do not give the wizard a back-out on step 1.** See above.

## Notes for implementers and tests

- **Nothing navigates to `/onboarding/setup`.** The route is mounted and `ROUTES.onboarding.setup`
  exists, but no caller in `apps/web`, `apps/mobile` or `libs` sends anyone there — the page is
  reachable only by typing the URL. The subscription flow that is meant to hand off to it does not
  yet.

    ```bash
    grep -rn "onboarding.setup\|/onboarding/setup" apps libs --include='*.ts' --include='*.tsx' | grep -v node_modules
    ```

- **The carousel is an overlay, not a route.** It mounts over `HomePage`, so home's data loads
  behind it. A test for home mocks the whole feature barrel
  (`jest.mock('../../onboarding', …)`) rather than the modal's internals.
- **Two specs guard this feature**, and they guard the two copy sources:
  `hooks/useOnboardingSteps.test.ts` (four steps, the live limits rather than the retired 5/5 pair,
  per-language copy and images) and `i18n.test.ts` (every `setupWizard.*` key present in ko and en,
  `{{max}}` and `{{place}}` interpolations intact, no cloud photo label). Both run with the app's
  suite. The shared frames have a spec each beside them (`StepFlowDialog.test.tsx`,
  `PhotoField.test.tsx`, `EditScreen.test.tsx`).

    ```bash
    npx jest --config apps/web/jest.config.js features/onboarding
    ```

- **Neither screen has a snapshot or a story.** Visual changes are checked in the browser preview,
  and the carousel needs `isFirstRun` to be true — clear the key or use the settings row.

## Further reading

- [state/stores.md](../../state/stores.md) — where app-level state lives and what is
  left in the preference store.
- [`@chatic/config`](../../../../../libs/foundation/config/README.md) — the registry, the lanes, and what
  `persist: 'shell'` means.
- [mypage](../mypage/README.md) — the settings row that calls `resetOnboarding()`.
- [home](../home/README.md) — the host of the carousel, and the place-profile overlay that follows
  it.

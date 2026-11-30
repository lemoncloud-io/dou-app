# @chatic/design-system-storybook

**The Storybook of the mobile design system, and the guide to it.** The design system is the Figma
system of the mobile web app as components: the screen-shaped building blocks `apps/web` renders —
headers, list rows, chat bubbles, bottom sheets, avatars, the token set they are coloured from and the
icon set they draw. They live in the `libs/design-system` packages below. This project exports nothing;
it holds the Storybook that shows them together and this guide.

It is not the repo's generic component library. That is [`libs/design-system/primitives`](../primitives), and the line
between the two is the first thing to get right — see [The boundary with
`libs/design-system/primitives`](#the-boundary-with-libsdesign-systemprimitives).

## Where the components live

The components sit in three `libs/design-system` packages, one per layer, and `apps/web` imports
each name from the package that defines it. Until this project replaced it, `@chatic/web-ui-kit`
re-exported all of them through one barrel; the names did not change when the barrel went.

| Layer (folder before) | Package                                                                     | Folder                                     |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------------ |
| `foundations`         | [`@chatic/design-system-components-mobile`](../components/mobile/README.md) | `libs/design-system/components/mobile/src` |
| `composites` but chat | [`@chatic/design-system-patterns-mobile`](../patterns/mobile/README.md)     | `libs/design-system/patterns/mobile/src`   |
| `composites/chat`     | [`@chatic/design-system-chat-mobile`](../chat/mobile/README.md)             | `libs/design-system/chat/mobile/src`       |

What is here is the Storybook showcase (`.storybook/`, its `tailwind.config.js` and
`src/styles/tokens.css`), whose stories come from the three packages and from `@chatic/subscription-ui`. The design rules below still hold for all of it; a
path below is under `libs/design-system/<layer>/mobile/src/` unless it says otherwise.

## Component notes

What each component is for, and the prop and behaviour notes a name or type cannot say, are kept
beside the code: [components](../components/mobile/docs/components/README.md) (with the
rules every component follows), [patterns](../patterns/mobile/docs/components/README.md)
and [chat](../chat/mobile/docs/components/README.md).

## Purpose

`apps/web` is the only app that renders these components, and it imports each package's entry and
nothing deeper. Imports that reach past an entry into internal paths number **zero**:

```bash
grep -rnE "@chatic/design-system-(components|patterns|chat)-mobile/" --include='*.ts' --include='*.tsx' apps | grep -v node_modules
```

The design system **owns no host state, no data and no copy.** It does not fetch, it does not know a domain model,
and it does not translate. Text and avatars arrive as props or slots, open/expanded state is owned by
the host, and `aria-label` defaults are English strings a caller overrides. Everything above that —
the screens, the hooks, the i18n catalogue — is `apps/web`.

## The boundary with `libs/design-system/primitives`

Two component libraries sit side by side, and the split is not by quality or by age. It is this:

|                    | `libs/design-system/primitives`                                          | the mobile design system (this guide)                          |
| ------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| What it is         | 21 shadcn/ui primitives under `src/components/ui/`, plus the `cn` helper | The DoU mobile design system                                   |
| Named after        | The interaction — `dialog`, `sheet`, `popover`, `tabs`                   | The place on screen — `AppHeader`, `ChatRoomHeader`, `ListRow` |
| Where it came from | `npx shadcn@latest add <name>` — regenerable                             | A Figma node, drawn by hand against the spec                   |
| Who uses it        | `apps/web`, `apps/desktop-web`, `apps/admin`, `libs/shared`              | `apps/web` only                                                |
| Decides            | Focus, portal, ARIA, dismiss — behaviour                                 | Spacing, colour, type, glyph — appearance                      |

**The rule: a component belongs in `ui-kit` when more than one app could name it without saying
"DoU", and here when it only makes sense inside a DoU mobile screen.** `Sheet` is a sheet anywhere.
`BottomSheet` — rounded top, drag handle, safe-area inset, keyboard-aware footer — is this app's
sheet.

The dependency runs **one way: this lib imports `ui-kit`, `ui-kit` never imports this lib.** That is
what keeps `desktop-web` and `admin` free of mobile-web components.

It is also a thin arrow. Production code here reaches into `ui-kit` for **3 of its 21 primitives**,
in 4 files:

```bash
grep -rn "@chatic/design-system-primitives/components" libs/design-system/{components,patterns,chat}/mobile/src --include='*.tsx' | grep -v '\.stories\.'
```

`alert-dialog` and `sheet` (overlay), `dropdown-menu` (both headers). Every one of them is pulled in
for Radix behaviour that is not worth reimplementing — focus trap, portal, escape and overlay
dismiss, ARIA wiring. Nothing visual is pulled in: `AlertDialog.tsx` goes as far as importing
`@radix-ui/react-alert-dialog` directly for the raw `Cancel`/`Action` nodes, because `ui-kit`'s
styled wrappers inject `buttonVariants` and `mt-2` through a Radix `Slot`, which concatenates rather
than tailwind-merges and breaks the two-up action row.

The grep also lists five files that import `useToastLift` from `toaster` — a hook, not a primitive.
Every bar this kit pins to the bottom of the screen (`FloatingButton`, the photo grid's footer,
`MediaViewer`'s and `DocumentViewer`'s action bars, `PhotoEditor`'s toolbar, `AttachPanel`) publishes its height through it,
so the app's snackbar rests above the bar instead of on its buttons.

`cn` is the one other thing taken from that package, through its barrel `@chatic/design-system-primitives` — 118 files import it:

```bash
grep -rln "from '@chatic/design-system-primitives'" libs/design-system/{components,patterns,chat}/mobile/src | wc -l
```

## Design principles

1. **Stateless and slot-based.** A component takes what it draws and reports what was clicked. Open,
   expanded and selected state lives in the host. `AppHeader`'s `switcherMenu` is a slot precisely so
   Radix owns the open state, not this lib. What a component may hold is the state of one gesture:
   `BottomSheet`'s drag offset, `PullToRefresh`'s pull distance and the refresh that pull started,
   `SwipeActionRow`'s sideways offset. It ends with the gesture, and what the gesture means —
   closing, refreshing, which row's actions are out — is still the host's. A slide is held the same
   way: `AttachPanel` and the photo grid's footer stay mounted while they slide out after the host has
   already closed them; `SelectedPhotoStrip` keeps drawing a removed photo while its space closes, and
   everything it last showed while the whole row closes; `RecentPhotoStrip` likewise keeps what it last
   showed — photos or skeleton tiles — while it folds away. That is all they keep — the host still owns
   the list.
2. **i18n-agnostic.** Labels default to English (`selectLabel = 'Select photo'`) and every one is a
   prop. A Korean string hard-coded in a component is a bug; a Korean string in a JSDoc comment
   naming a Figma layer is not.
3. **Semantic tokens, not colours.** Components use `text-foreground`, `bg-surface`, `bg-brand-ink`,
   `border-avatar-ring` — never a raw hex. The exception is deliberate and documented in place:
   `CloudAvatar`'s 8-colour name-hash palette is a rotation, not a meaning, so it has no semantic
   token. Two more are drift, not exception. The grep, not this sentence, is the check:

    ```bash
    grep -rnE "(bg|text|border)-\[#" libs/design-system/{components,patterns,chat}/mobile/src --include='*.tsx' | grep -v '\.stories\.'
    ```

4. **One icon source.** Exactly one file imports `lucide-react` — the icon barrel of
   `@chatic/design-system-assets`, re-exported here as `resources/icons` — and components import
   `Icon*` aliases from it. Swapping the icon library later touches that file and
   nothing else. An alias with no current caller is the normal state of a kit barrel, not dead code.
5. **Layers only point down.** chat → patterns (`composites`) → components (`foundations`) →
   `@chatic/design-system-assets`, and never back up — each step is now a package dependency, so the
   project graph enforces it. A foundation that needs a composite is a sign the composite is in the
   wrong layer.
6. **Every component has a test and a story.** 136 spec files and 109 story files against 117 exported
   components. The story is the visual contract for QA and design; the test is the behavioural one.

## Scope

**In** — Figma-spec components for the mobile web app, the semantic token sheet they resolve against,
the icon aliases and brand assets they draw, and the Storybook showcase that renders all of it.

**Out** — the shadcn/ui primitives (`libs/design-system/primitives`); anything `apps/desktop-web` or `apps/admin`
renders (they use `libs/design-system/primitives` directly and import nothing from here); screen composition, routing,
data and translation (`apps/web`); the block-renderer components (`libs/block-kit`).

## Structure

```mermaid
flowchart TD
    classDef comp fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef found fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;
    classDef res fill:#fff7e6,stroke:#ffd591,stroke-width:2px,color:#873800;
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    App["apps/web<br/><i>98 files</i>"]:::ext
    SB["Storybook showcase<br/><i>.storybook/</i>"]:::ext

    CH["chat × 22<br/><i>@chatic/design-system-chat-mobile</i>"]:::comp
    C["patterns × 59<br/><i>@chatic/design-system-patterns-mobile — header · overlay · list · media · …</i>"]:::comp
    F["components × 44<br/><i>@chatic/design-system-components-mobile — button · input · avatar · badge · …</i>"]:::found
    R["@chatic/design-system-assets<br/><i>75 icons · 7 images</i>"]:::res

    UK["@chatic/design-system-primitives<br/><i>3 of 21 primitives</i>"]:::ext
    CN["@chatic/design-system-primitives<br/><i>cn</i>"]:::ext

    App --> CH
    App --> C
    App --> F
    App --> R
    SB -.->|"stories"| CH
    SB -.-> C
    SB -.-> F
    CH --> C
    CH --> F
    C --> F
    C --> R
    F --> R
    C -.->|"overlay · header"| UK
    C --> CN
    F --> CN
```

Arrows never point up. `foundations` imports no composite, `resources` only re-exports `@chatic/design-system-assets`, and
foundation groups do not import each other — `avatar` knows nothing about `badge`. Composites compose
each other exactly once, `ListSection` → `SectionHeader`.

### Where a component goes

```mermaid
flowchart TD
    Q1{"Would another app<br/>name it without saying DoU?"}
    Q2{"Does it compose<br/>other components?"}
    UK["libs/design-system/primitives<br/>shadcn primitive"]
    CO["composites/&lt;group&gt;"]
    FO["foundations/&lt;group&gt;"]

    Q1 -->|yes| UK
    Q1 -->|no| Q2
    Q2 -->|yes| CO
    Q2 -->|no| FO
```

### Directories

```text
libs/design-system/storybook/
├── .storybook/             main.ts (story globs), preview.ts (theme and frame toolbars), preview.css
├── tailwind.config.js      mobileColors + the content globs of every package with stories
└── src/styles/tokens.css   Storybook's token layer: the mobile tokens + five values Storybook keeps
libs/design-system/assets/src/   icons (75 exports, @chatic/design-system-assets/icons) and
                                 7 brand images (@chatic/design-system-assets/images)

libs/design-system/components/mobile/src/   13 groups, 44 components (was foundations/)
    avatar(7) · button(9) · input(8) · badge(8) · brand(2) · chip(2) · audio(2) ·
    bubble · checkbox · divider · switch · text · toast (1 each)
libs/design-system/patterns/mobile/src/     9 groups, 59 components (was composites/)
    list(9) · media(12) · overlay(9) · section(5) · header(5) ·
    layout(4) · subscription(7) · feedback(3) · navigation(5)
libs/design-system/chat/mobile/src/         22 components (was composites/chat/)
```

Ten files are internal — used across a group but absent from every group barrel, so grepping the
public API will not find them. Two of them are now used across a package boundary, so their
package's root entry exports what the next package needs, and this barrel passes it on:
`FLOATING_PANEL` (components, for the photo grid's footer), and `useSlidePresence`, `SLIDE_MOTION`
and `SLIDE_FALLBACK_MS` (patterns, for the chat `AttachPanel` and its test):

- `components/…/avatar/avatarBase.tsx` — `AvatarFrame`, the circle `ImageAvatar`, `DefaultAvatar`,
  `ProfileAvatar`, `PlaceAvatar` and `ChatAvatar` are drawn in. It owns the stroke (see [Picking an avatar](#4-picking-an-avatar)).
- `components/…/button/floatingPanel.ts` — the shared class string for floating surfaces.
- `patterns/…/header/HeaderGlass.tsx` — the blurred header backdrop. Mounted while `<html>` carries
  `data-page-transition` (set by `@chatic/shared`'s `useNavigateWithTransition`), it holds its opaque
  pane until the attribute comes off — 1.5s at most: WebKit paints no `backdrop-filter` inside a view
  transition's snapshots, so the frost would otherwise arrive in one frame as the slide ends. The
  attribute is not set on Android, whose Blink WebView paints the frost during the transition. It is
  the one input in this kit that a component reads in script rather than through a prop, and its name
  is a string declared in both libs: their tests pin the same literal, and nothing else checks that
  the two match.
- `patterns/…/overlay/viewerShell.ts` — what the two full-screen photo screens, `MediaViewer` and
  `PhotoEditor`, share: the slide-in timing, the guard against events bubbling out of a portal, and
  the pager's swipe thresholds. One copy, so a swipe turns both screens' pages the same way.
- `patterns/…/overlay/DocumentViewer.tsx` — a document read on the phone in `MediaViewer`'s frame (the
  same slide-in, close button, position along the top and bottom bar, which takes the host's
  `MediaViewerActionButton`s), with the pages in one scrolling column instead of a pager. It draws no
  document itself: the host passes `pages` with a `renderPage` (pdf.js, in the app), so this kit never
  loads a renderer. Only pages near the view hold a canvas. Pinch and double tap zoom the pages
  (`documentZoom.ts` holds the range, the double-tap rule and the scroll that keeps the fingers' point
  in place).
- `patterns/…/overlay/slidePresence.ts` — how something slides into its resting place and back out:
  `AttachPanel` and the photo grid's footer up from below (on `transform`), `SelectedPhotoStrip` and
  `RecentPhotoStrip` open from no height (on `height`). A CSS transition rather than the Radix overlays'
  keyframes, because a keyframe always plays from its first frame and a panel closed halfway up would
  jump to its resting place first; the element stays mounted until its exit has played. A change can
  also be `instant` — in place, or gone, in the very commit that asks, with no transition at all — which
  is how the attach panel trades places with the soft keyboard: the keyboard does the moving, and the
  panel only has to be there, or not, under it. Each change reports once it has settled (`AttachPanel`'s
  `onTransitionEnd`, the strip's `onExited`), on `transitionend` or, where that never comes (a hidden
  tab), after the slide's length plus 100ms; under reduced motion every change is instant and reports at
  once. The easing is `VIEWER_MOTION`'s, written out as a property — an arbitrary `ease-[…]` class emits
  no rule with tailwindcss-animate installed — and `slideEase` is the same curve as a function, for
  motion CSS cannot carry: the strip's scroll toward a photo that is still widening into it, and a
  host's own frame loop.

    That loop is the one thing here a host can reach. `AttachPanel motion="external"` hands the slide to
    the host: the panel runs no transition, the host writes its `transform` on every frame (through the
    panel's `ref`, `AttachPanelHandle`) and calls `settle()` when done. It exists because two
    transitions do not start together everywhere — on iOS WebKit the panel's composited transform moved
    a frame before a composer's padding did, and the composer trailed the panel — while one loop writing
    both from one eased value cannot part them. Until the host settles a slide the panel rests where it
    started, so a frame the host has not drawn yet shows the slide's first frame; instant changes stay
    the panel's own and clear whatever the host last wrote. For that loop the overlay barrel exports
    `SLIDE_MS`, `slideEase` and `prefersReducedMotion`. The hook is not meant for hosts either; it
    reaches the patterns entry only because `AttachPanel` now sits in another package.

- `patterns/…/media/useBoxSize.ts` — an element's measured size, kept current through a
  `ResizeObserver`. An edited photo is drawn by one CSS `matrix()` that has to know its box, which no
  CSS length can supply.
- `patterns/…/media/editedPhotoLayout.ts` — fits the edit's export plan (`planPhotoEdit`) into a box,
  so the picked strip, the editor and the crop stage draw the pixels the send will produce.
- `patterns/…/media/PhotoCropStage.tsx` — the crop box, its eight handles and the dimmed photo under
  it: `PhotoEditor`'s crop mode, which owns the draft it edits. Its drag arithmetic is the pure
  `cropBox.ts` beside it, as `MediaViewer`'s zoom is `imageZoom.ts`.
- `patterns/…/media/cropBox.ts` — `dragCropRect`, the crop box's drag arithmetic: a handle's or the
  box's drag applied to the crop, kept inside the photo, above a minimum size and on the preset's
  ratio. Pure and unit-tested; kept out of the barrel on purpose, since only the crop stage drags a
  box.
- `chat/…/ProgressRing.tsx` — the determinate ring: `MessageFileCard`'s download (with a
  stop mark, since another press cancels) and upload, and a sending `MessageMediaTiles` tile's mark
  with the percentage inside it. The hosts give it its accessible name and value.

### Audio and room files

The audio pieces share one vocabulary so every surface that shows an audio file reads the same:
`components/…/audio` holds the two numbers they print (`formatAudioClock` — `0:07`, `35:47`, `1:12:05` —
and `formatAudioSize` — `17.0MB`, whatever the magnitude), the seek bar (`AudioSeekBar`) and the speed chip
(`PlaybackRateChip`). The seek bar holds only the drag in progress: it reports where the finger is
(`onScrub`) and seeks once, when the drag ends. `AudioMessageBubble`, `MiniAudioPlayer`, `AudioDetailLayout`
and `RoomFileRow` build on them; none of them plays anything — the host owns the one player and passes its
state down.

`Waveform` draws bars the host computed, or, without them, a decorative shape seeded by a string
(`decorativeWaveform`) so the same file always draws the same shape. The room-file screens add
`RoomFilesSummary`, `RoomFilesTabs`, `RoomFileRow`, `RoomMediaGrid`, `MonthGroupHeader`,
`RoomFilesHeader` (the screen's own header: its right side holds a search icon and a text action, which
`ModalTopBar`'s 44px slots cannot), `FileSelectionHeader`, `FileSelectionActionBar` (icon actions with an optional notice — not the
notifications' two-button `SelectionActionBar`) and `RoomFileMoreSheet`; the detail adds
`AudioDetailMoreSheet`, a failed send `FailedSendActions`, and sending audio `AudioSendSheet` and
`UnsendableFilesDialog`.

### Photo editing

Edits are instructions, never pixels: a `PhotoEdit` (crop, quarter turn, mirror, aspect preset)
measured against the whole upright original. `photoEdit.ts` is the one place that turns it into
geometry, `planPhotoEdit`, and everything that shows an edit goes through it — `EditedPhotoImage` lays
a rendition out at the original's size and maps it into its box with the plan's matrix, and the app's
export at send draws a canvas with the same matrix. A thumbnail and the sent photo cannot disagree
about what was cropped.

`PhotoEditor` holds only the crop mode's draft; the items, the page and the stored edits are the
host's, and so is what leaving means — ✕ and Escape ask (`onCancel`) rather than close, so the app can
confirm before throwing edits away.

## Usage

One entry point per package: import each name from the package that defines it.

```ts
import { Button, IconSearch, PlanBadge, ProfileAvatar } from '@chatic/design-system-components-mobile';
import { AppHeader, ListRow } from '@chatic/design-system-patterns-mobile';
import { douLogo } from '@chatic/design-system-assets/images';
```

Icons come from `@chatic/design-system-assets/icons` and brand images from
`@chatic/design-system-assets/images`. Every component exports a `*Props`
interface, accepts `className`, and carries JSDoc on each prop naming the Figma node it implements —
the source is the API reference, and there is no generated one.

```tsx
<AppHeader
    kind="cloud"
    name={cloudName}
    onSwitcher={openCloudSwitch}
    planTier="pro"
    onPlanClick={goToSubscription}
    onSearch={openSearch}
    avatar={<ProfileAvatar src={photo} size={36} />}
    onProfile={goToProfile}
    switcherLabel={t('homeHeader.selectCloud')}
    searchLabel={t('homeHeader.search')}
    profileLabel={t('homeHeader.profile')}
/>
```

### Wiring

Nothing is assembled here — there is no provider and no root component to mount. What a host has to
supply is the token layer the classes resolve against, and the two hosts do it differently:

```text
Storybook    .storybook/preview.css  →  @import src/styles/tokens.css
                                          → @import the mobile tokens (libs/design-system/tokens/mobile)
                                        + libs/design-system/storybook/tailwind.config.js (mobileColors)

apps/web     src/styles.css          →  @import the mobile tokens
                                        + apps/web/tailwind.config.js (mobileColors), whose content
                                          globs reach the packages through createGlobPatternsForDependencies
```

Both hosts read one token set, `@chatic/design-system-tokens-mobile`, and one colour map, its
`mobileColors`. `src/styles/tokens.css` adds values on top for Storybook only: four colours
(`--destructive`, `--bubble-other`, `--bubble-other-foreground`, `--toast-foreground`) where the kit's
copy had drifted from the app's, and `--app-width: initial`, so the kit's own `max-w` fallbacks still
apply there as before. Moving the tokens kept each host's colours and widths as they were.
Settling them is a design decision, not part of the move. A token added to the mobile layer reaches
both hosts at once.

One optional input arrives outside the token layer: `HeaderGlass` reads `data-page-transition` on
`<html>`, which `@chatic/shared`'s `useNavigateWithTransition` sets while a navigation runs. A host
that never sets it — Storybook, or a navigation that does not go through that hook — gets glass
headers that fade in at mount, as they did before the attribute existed.

## Scenarios

### 1. Adding a component

Decide the layer with the diagram above, then add three files to the group in that layer's package —
`Thing.tsx`, `Thing.test.tsx`, `Thing.stories.tsx` — and one line to the group's `index.ts`. Nothing
needs touching at either `src/index.ts`: the package entry re-exports whole groups, and this barrel
re-exports whole packages.

### 2. Adding an icon

Icons live in `@chatic/design-system-assets` (`libs/design-system/assets/src/icons`). A lucide glyph
becomes a semantic alias in its `index.ts` (`export const IconPin: LucideIcon = Pin`). A
Figma-exported glyph with no lucide equivalent becomes its own `IconThing.tsx` in the same folder
and is re-exported from that barrel. This lib's `resources/icons` re-exports the set, so components
keep importing from there. Never import `lucide-react` from a component.

### 3. Reaching for a Radix primitive

Import it from `@chatic/design-system-primitives/components/ui/<name>` and restyle the content node. If the styled
wrapper's own classes fight the Figma layout — the concatenation problem `AlertDialog.tsx` hit — drop
to `@radix-ui/react-<name>` for that node only and leave a comment saying why. Do not restyle the
primitive inside `libs/design-system/primitives`: three other consumers render it.

### 4. Picking an avatar

Seven components draw a circle and they are not interchangeable.

| Component       | Use when                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ImageAvatar`   | A photo URL exists and nothing else is needed. Numeric `size`, default 46                                                                                           |
| `ProfileAvatar` | The 86px profile circle, with a `+` badge when `onSelect` is passed. Absorbs the photo-missing fallback itself through `glyph`: `user` / `group` / `place` / `home` |
| `DefaultAvatar` | A person or room with no photo, in a list row or header. `variant`: `user` / `group`                                                                                |
| `PlaceAvatar`   | A place's initial on the single brand disc — every place shares one tone                                                                                            |
| `CloudAvatar`   | A cloud's initial on a tone hashed from its name, so a cloud keeps its colour                                                                                       |
| `ChatAvatar`    | A chat with no photo — a speech bubble on a faint navy tint                                                                                                         |
| `AvatarGroup`   | Overlapping stack plus a member count. Presentational — the host builds the nodes and owns the self-vs-peer ring                                                    |

**The stroke sits on top of the picture, not around it.** Figma strokes an avatar on the inside and
paints that stroke over the content, so a 42px photo is a 42px photo whose outermost pixel is
covered by a 1px line. A CSS `border` on the clipping box does something else — it shrinks the
content to 40px and lays the line beside it — so `AvatarFrame` clips the content to the full circle
and draws the stroke as a separate layer above it. The two layers share one grid cell instead of
being absolutely positioned: a positioned avatar would paint over a static sibling it overlaps, like
the `+N` chip that ends `ThreadSummary`'s face stack. `size` is therefore always the outer diameter,
stroke included, and a full-size glyph (`IconUser` at `size`) lines up with the circle exactly.

Which stroke a frame gets follows what the avatar stands for:

| Stroke                             | Drawn by                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `border-avatar-stroke` (`#E4EAEC`) | `ImageAvatar`, `DefaultAvatar`, `ProfileAvatar` (every glyph but `home`) — a photo or its placeholder |
| `border-avatar-ring` (`#F4F5F5`)   | `PlaceAvatar`, `ChatAvatar` — the same tone as the place disc, as Figma draws it                      |
| none                               | `ProfileAvatar glyph="home"`, `CloudAvatar`                                                           |

A photo and its placeholder share one stroke on purpose, so a member reads the same with and without
a photo. An outer `ring-*` from the host — an overlapping stack punching a gap between faces — is a
separate thing and still works: it is a box-shadow outside the frame, not the stroke.

One inconsistency is real and worth knowing before you match a design:
`ChatAvatar`'s `sm/md/lg` is 36/46/56 where `PlaceAvatar` and `CloudAvatar` read 36/40/46 (and
`CloudAvatar` alone adds an `xl` of 86 for the cloud management screens' identity head). Folding
all seven into one variant-driven `Avatar` is an open decision (ADR-0094, decision 6) that has not
been taken; until it is, the divergence is the state of the code and not a bug to fix in passing.

The one avatar rule that is easy to get wrong: `ProfileAvatar glyph="home"` is the only placeholder
on a _light_ disc, and the DoU character it draws paints no circle of its own, so it is inset to
58/86 of the diameter instead of going full-bleed. A new illustration that does paint its own circle
goes full-bleed like `glyph="place"`. Mixing the two paths makes the character overflow its circle.

### 5. Changing a colour

Change the custom property, not the class. A new token means two edits in
`libs/design-system/tokens`: the declaration in `mobile/src/light.css` and `mobile/src/dark.css`
(or in the common `src/light.css` / `src/dark.css` when desktop has the same value), and the entry in
`mobileColors` (`mobile/src/tailwind.cjs`). Storybook and `apps/web` both read those files, so
neither can miss it. See [the tokens README](../tokens/README.md).

### 6. Writing a test

Each of the three packages has its own `jest.config.js`: it runs jsdom, registers
`@testing-library/jest-dom` through `src/test-setup.ts`, and maps CSS and image imports to the stubs
in `src/__mocks__/`. This package keeps its `src/__mocks__/` because other projects' jest configs
point at it; it has no tests of its own any more. Each package's jest config also maps `@chatic/*` to lib sources
directly, so a change in `libs/design-system/primitives` is picked up with no build step. Assert behaviour and
accessible names; leave pixel values to the story.

## How to verify

```bash
npx tsc -b libs/design-system/storybook/tsconfig.json --force   # the Storybook config
npx nx run-many -t typecheck,test -p @chatic/design-system-components-mobile @chatic/design-system-patterns-mobile @chatic/design-system-chat-mobile
```

- Type checking must be `tsc -b`. Inside the lib, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing.
- Jest does not type check — the base sets `isolatedModules`, so ts-jest transpiles. That is why the
  spec project is referenced: without it, a prop a test passes that the component no longer accepts
  compiles fine and fails at runtime, or not at all.
- `tsconfig.spec.json` must **not** set `module: "commonjs"`. The base's `moduleResolution: bundler`
  rejects it with TS5095, which is how these spec files went without a type check.
- A stale `dist`/`out-tsc` produces phantom errors after a directory moves. `rm -rf` and look again.
- Downstream: `apps/web` is the only app that imports these packages, and `nx typecheck web` covers it.
  The packages, this project and `web` are in `verify.yml`'s typecheck step, so CI catches a break
  without a hand check.
- **Stories are type checked too.** Each package's `tsconfig.json` references the lib, spec **and**
  storybook projects, so a `*.stories.tsx` that no longer matches its component is a build failure rather than
  a surprise in the Storybook UI.

```bash
npx nx typecheck @chatic/design-system-storybook
npx nx typecheck web
npx nx lint @chatic/design-system-storybook
npx nx run-many -t lint -p @chatic/design-system-components-mobile @chatic/design-system-patterns-mobile @chatic/design-system-chat-mobile
npx nx storybook @chatic/design-system-storybook         # light/dark toolbar, 390px frame
npx nx build-storybook @chatic/design-system-storybook
```

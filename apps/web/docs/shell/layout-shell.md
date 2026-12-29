# layout shell — the floating bottom nav and the app-width cap

> Scope: `apps/web/src/app/ui/layouts/UnifiedLayout.tsx`,
> `apps/web/src/app/ui/components/{BottomNavigation,BottomNavSpacer}.tsx`,
> `libs/design-system/patterns/mobile` `src/navigation/FloatingTabBar.tsx`, `libs/design-system/assets` `src/icons/NavIcons.tsx`,
> the mobile tokens in `libs/design-system/tokens/mobile` (`--app-width`, `--brand-glyph`), and the bottom insets of the chat composer
> (`ChannelRoomPage`, `ThreadPage`).

`UnifiedLayout` wraps every route and renders the floating bottom navigation exactly once,
showing or hiding it and picking the active tab from the current path. Pages never render their
own nav.

## Ownership split

| Layer                                                 | Owns                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| `UnifiedLayout` (apps/web)                            | whether the nav shows, the unread total and notification dot it is fed         |
| `BottomNavigation` (apps/web)                         | the tab route set, active-tab matching, navigation on select                   |
| `FloatingTabBar` (libs/design-system/patterns/mobile) | stateless rendering — pill, icons, badge, floating position, safe-area padding |

`FloatingTabBar` knows nothing about `react-router` or the app's routes: everything it draws comes
in as props (`items`, `onSelect`). `BottomNavigation` is the adapter that connects those props to
`ROUTES.home` / `ROUTES.notifications` / `ROUTES.mypage.root` and `useLocation()`.

```ts
// libs/design-system/patterns/mobile — no react-router import
export interface FloatingTabBarItem {
    key: string;
    label: string;
    icon: React.ReactNode;
    activeIcon?: React.ReactNode;
    badge?: number; // > 0 shows it; above badgeMax (default 999) clamps to "+999"
    badgeLabel?: string; // aria-label becomes "{label}, {badgeLabel}" — the name always leads
    dot?: boolean; // a red dot on the icon instead of a count; a count wins when both are set
    dotLabel?: string;
    active?: boolean;
    testId?: string; // rendered as data-testid on the tab
}
```

## What the bar draws

The selected tab is a tinted capsule holding its filled icon and its name; every other tab is its line
icon alone, so an unselected tab is named for screen readers by its `aria-label` only. `BottomNavigation`
passes each tab both glyphs (`icon`, `activeIcon`: `IconNavChat`/`IconNavChatSolid`,
`IconNavBell`/`IconNavBellSolid`, `IconNavMy`/`IconNavMySolid`, and `IconNavMiniApp`/`IconNavMiniAppSolid`
from the kit). The tabs are chat, notifications and MY; while `feature.miniApp.tab` is on (every build
by default), mini apps is the second of four — the design's order. Three tabs hug their
72px slots, a narrower pill centred over the column. Four would not fit that way on a 375 screen —
three slots, the gaps and the selected tab's label run past 343px and push the last tab out of the
pill — so a bar of four takes the full width (343px there, the design's four-tab bar) and its
unselected tabs share what the selected one leaves, down to 56px each.

Moving to another tab plays the shell's selection haptic; a tap on the tab already open plays nothing.

The notifications tab carries a dot, not a count, while the inbox where the session is holds an unread
item (`hasUnreadInScope(useScopedNotifications())`, worked out in `UnifiedLayout` like the chat
count).

The unread badge hangs off the icon's top-right corner on an icon-only tab, and moves to the
capsule's own corner when its tab is selected, since the name starts right under where it would
otherwise hang. A screen reader hears the tab's name before the count ("Chat, 5 unread"): with the
name gone from an unselected tab's face, a bare "5 unread" would not say which tab it is on.

Changing tabs animates over 300ms, in CSS only: the new tab's label unfolds while the old one's folds
(a one-column grid going between `0fr` and `1fr`, the way to animate a width the text decides), so
the two tabs widen and narrow in step; the capsule's tint and the line/filled glyphs cross-fade on the
same clock. It plays live because a tab switch is a `replace` navigation, which runs no page view
transition over the bar. `prefers-reduced-motion` turns every one of those transitions off.

The surface is glass, approximated in CSS — an 8px frost with a saturation lift, a lit rim on the
top-left edge and a fainter one opposite. The design's glass also refracts, which only Chromium can
draw from HTML: WebKit, and so the iOS app's WKWebView, ignores an SVG filter in `backdrop-filter`.
Rather than give Android a lens iOS cannot have, both draw the same bar without one. A native glass
bar over the WebView on iOS is the way to the real material, and is not built because every web
overlay (sheets, dialogs, the snackbar) would then draw beneath it. ADR-0286 has the full trade.

## Where the nav shows

```mermaid
flowchart TD
    A[UnifiedLayout render] --> U[useActiveCloudUnreads]
    A --> B{pathname in BOTTOM_NAV_PATHS?}
    B -- "'/', '/notifications' or '/mypage'" --> C[BottomNavigation unreadTotal, dot]
    B -- anything else --> D[Outlet only]
    C --> H[FloatingTabBar]
    U -- unreadTotal --> C
```

`BOTTOM_NAV_PATHS` (`UnifiedLayout.tsx`) is an exact-match whitelist of `[ROUTES.home,
ROUTES.notifications, ROUTES.mypage.root]` — a detail page, an edit screen, or a chat room hides the
nav by not being on the list, not by an exclusion rule. Adding a tab destination means adding it here.
`ROUTES.miniApps.root` joins it only while `feature.miniApp.tab` is on, read beside the list: a tab the
nav draws but this check leaves out would take the nav away on its own screen.

A second, unrelated whitelist — `MAIN_VARIANT_PATHS` (currently just `/`) — picks the container's
scroll model (`min-h-dvh`, page scroll vs. a fixed `h-dvh` detail shell). The two lists answer
different questions and can diverge: `/mypage` shows the nav but is not the main scroll variant.

## Unread badge: one shared observation, three readers

The chat-tab badge count comes from `useActiveCloudUnreads()`, which reads a single observation
computed once by `ActiveCloudDataProvider` and shared by three consumers: the native app-icon badge
(`UnreadBadgeRunner`, cross-cloud), `UnifiedLayout`'s bottom-nav badge (active-cloud total), and
`HomePage`'s per-place and per-channel counts. Before this, each of the three assembled the same
number from its own channel + per-channel-join observers — every join write recomputed it three
times over. `UnifiedLayout` only _reads_ the shared total; it does not own the aggregation.

## Trailing clearance, not page padding

The two screens the nav sits over (`HomePage`, `MyPage`) end their scroll content with a
`<BottomNavSpacer />` rather than a bare padding class. The nav's own geometry is baked into it:
62px pill + 18px offset = 80px above `--safe-bottom`, plus 224px of scroll clearance, split into a
fixed height and a separate `pb-safe-bottom` div deliberately kept out of one `calc()`. The native
shell sets `--safe-bottom` with `style.setProperty` at runtime, which accepts any string — a missing
inset produces something like `undefinedpx`, and a single invalid `calc()` collapses to `0`, which
used to erase the fixed 224px along with the inset. Splitting the two means a bad inset only costs
the inset.

Every other page whose own scroll container runs to the bottom edge — settings, cloud and place
settings, policies, pairing, search, a room's files — ends it with `<SafeAreaBottomSpacer />`, the
same split without the nav: the page keeps its fixed bottom padding (`pb-8`, `py-6`) as breathing
room, and the spacer adds `--safe-bottom` below it. A fixed padding on its own is not enough on
Android, where the WebView runs under a 3-button navigation bar of about 48px, and a 32px padding left
the last card under the buttons. Pages that dock a CTA (`KeyboardAwareLayout`,
`KeyboardSafeAreaSpacer`) or open in a slide-up/fullscreen `DialogContent` or a `BottomSheet` already sit
above the inset and do not need it. Neither do pages on `ScreenLayout`: it clears the inset under its
`footer`, or at the end of its scrolled content when there is none. Pages import `SafeAreaBottomSpacer`
from its own file, not the `ui/components` barrel, which page tests replace with a stub.

## Docked footers ride above the inset and the keyboard

A button pinned to the bottom of a screen has two things to clear: the bottom inset while the
keyboard is down (the iOS home indicator, Android's navigation bar — about 48px on a 3-button bar),
and the keyboard while it is up. The WebView does not shrink for the keyboard (`adjustNothing` on
Android, the same on iOS), so the shell injects `--keyboard-height` and each docked footer stands on
a strip of `max(--safe-bottom, --keyboard-height)`. `max()`, never a sum: the keyboard already covers
the inset. Four primitives own that strip, and a footer inside one of them pads only its own
breathing room (`FloatingButton`'s `pb-4`):

| Primitive                                             | Used by                                                                    | Strip                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `KeyboardAwareLayout` (`ui/layouts`)                  | route form pages, e.g. profile, cloud and place edit, email login, account | `max(safe, keyboard)` under its `footer`                         |
| `ScreenLayout` (`libs/design-system/patterns/mobile`) | the subscription screens, the setup wizard, email verify, purchase done    | `max(safe, keyboard)` under its `footer`                         |
| `KeyboardSafeAreaSpacer` (`ui/layouts`)               | full-screen dialogs and tabs, e.g. create place and room, phone login      | `max(safe - 1rem, keyboard)`, placed by the caller after its CTA |
| `BottomSheet` (`libs/design-system/patterns/mobile`)  | every bottom sheet                                                         | the panel rises by the keyboard and drops the inset meanwhile    |

A footer that adds its own inset inside one of these primitives pads it twice.

A centred card (`dialog` / `alert-dialog`'s default variant in `libs/design-system/primitives`) has the same problem
the other way up: centred on the whole window, its field and buttons sat behind the keyboard. Its
`top` is `calc(50% - var(--keyboard-height) / 2)` — the middle of what the keyboard leaves — and its
height cap takes the keyboard off too. A host that sets no `--keyboard-height` (a browser, the desktop
app) keeps `50%`. The three screens built on that variant as full-height surfaces — phone login,
email verify, purchase done — pass `top-[50%]` back: a whole screen lifted by half the keyboard would
lose its header, and the screen's own layout already keeps its button above the keyboard.

Tapping empty space closes the keyboard on every screen — [keyboard-dismiss.md](./keyboard-dismiss.md).

## Snackbar clearance (`--toast-lift`)

The snackbar (`@chatic/design-system-primitives`'s `Toaster`, mounted once in `AppRuntime`) rests at the bottom,
above the taller of `--safe-bottom` and `--keyboard-height`: 8px over the tallest bar a screen pins there, or 16px over the inset when there is none. `AppRuntime` sits above the router, so
the toaster cannot tell what is pinned to the bottom. Each bar tells it instead, by calling the
kit's `useToastLift(px)` with its own height while it is mounted:

| Bar                                                       | Lift                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------- |
| `BottomNavigation` (home, my page)                        | 80px — the 62 + 18 geometry                                   |
| `FloatingButton`'s CTA panel                              | its measured height (`ResizeObserver`)                        |
| `PhotoGridSheet`'s pick footer (edit row, checkbox, send) | its measured height (`useBoxSize`); the sheet itself opts out |
| `MediaViewer`'s share and save bar                        | 76px, while the bar shows                                     |
| `PhotoEditor`'s footer (strip, tool row, send)            | its measured height, while the editor is open                 |
| `AttachPanel` (the chat composer's attach panel)          | its body height, while it is open                             |
| The room and thread composer                              | its height above the inset                                    |
| `KeyboardAwareLayout`'s `footer`                          | its height above the inset                                    |
| `ScreenLayout`'s `footer` (link clouds, purchase done)    | its height above the inset                                    |
| `PlaceChannelManagePage`'s read and leave row             | its height above the inset                                    |
| `InviteWaitingPage`'s disabled composer row               | its height above the inset                                    |
| `SelectionActionBar` pinned to the screen (notifications) | its height above the inset                                    |
| `FileSelectionActionBar` (room files)                     | its height above the inset                                    |
| `DocumentViewer`'s action bar                             | 76px, while the bar shows                                     |
| `BottomSheet` (phone width)                               | its height less the safe-area padding, while shown            |

A bar pinned to the bottom that publishes nothing is covered by the snackbar: there is no floor to hide the
omission. A bar whose measured height includes its own bottom-inset padding hands it to
`useToastLiftOverInset` (in apps/web, `useBottomChromeToastLift`), which takes the inset off because the
toaster adds it back; a screen's own bar measures itself with `useChromeInsets`. A `ScreenLayout` footer that is a
`FloatingButton` publishes twice with the same height, which the registry takes once.

The hook keeps every active lift in one registry and writes the tallest to `--toast-lift` on
`<html>`, so bars can come and go in any order: a dialog's CTA that opens over the tab bar keeps its
lift when the tab bar steps aside for the keyboard. While the keyboard is up (`useKeyboardOpen`) the
nav asks for nothing — the WebView does not shrink, so the bar is behind the keyboard and the
snackbar already rides on `--keyboard-height`. The CTA panel sits on `KeyboardSafeAreaSpacer`, whose
height never exceeds `max(--safe-bottom, --keyboard-height)`, so its own height is enough to clear it
with the keyboard up or down.

Unlike `BottomNavSpacer`, the offset is one `calc()` — the keyframes need the whole sum as a single
`--snackbar-offset`. A malformed inset collapses it to `0`, which leaves the snackbar flush with
the bottom edge: worse-placed, still visible. The offset is capped at `SNACKBAR_CEILING`, so a lift taller than the
screen leaves room for (the toaster measures what it shows as `--snackbar-stack` and the visible height as
`--snackbar-room`) puts the snackbar 16px below `--safe-top` instead of past it. That is where a tall sheet's
snackbar goes: over the top of the sheet, not the rows its actions live on (ADR-0425).

The snackbar's keyframes are declared in this app's Tailwind config, and the toaster's classes only mean
anything against it. Reduced motion has to name each state (`motion-reduce:data-[state=open]:animate-none`
and the `closed` twin): a bare `motion-reduce:animate-none` loses to the state rules on specificity. Top
positioned toasts (the in-app push banner) clear the notch with `--safe-top`, which the native WebView injects
and which falls back to 0 in a browser; only `top` is set, so bottom toasts keep the toaster's defaults.

On screens with a bottom composer (the chat room, a thread) the composer publishes its height above the
inset through `useBottomChromeToastLift`, and the attach panel its own while it is open. The snackbar closes
on the toaster's timer, which nothing pauses: Radix's pause on touch and window blur never resumed in the
WebView. The decisions and their alternatives are ADR-0160, ADR-0422 and ADR-0425.

## The attach panel takes the keyboard's place

The WebView does not shrink for the software keyboard: the keyboard covers the bottom of the page, and
the shell injects its height as `--keyboard-height`. The chat composer floats at the bottom of the
room and the thread and pads itself up by that height, and the message list clears the composer by
the composer's measured border-box height (`useChromeInsets`), so one padding keeps both above the
keyboard.

The composer's attach panel (`AttachPanel`, opened from its + button) sits in that same place. It is
laid along the bottom of the page's positioned container — it is rendered inside it, not portalled —
and the composer pads by the larger of the two (`COMPOSER_PADDING_BOTTOM`):

```
padding-bottom: max(8px, var(--safe-bottom), calc(max(var(--keyboard-height), var(--attach-inset)) + 8px))
```

`--attach-inset` is the panel's share, and nothing renders it: the panel's slot (`useAttachPanelSlot`,
inside `useChatImageAttach`, which the page hands its composer's ref) writes it on the composer's own
element. It is the panel's whole height — its body and the safe area — while the panel is in place, 0
once it is gone, and every height in between, frame by frame, while the panel slides (below). The list
follows the composer as it does for the keyboard, with no rule of its own. The panel opens at the last
keyboard height seen on the page, so the two are the same height; the shell's keyboard height already
runs to the screen edge, so the panel's body is that height less the safe area, which the panel adds
below itself.

The keyboard and the panel hand the place over like one surface, and the larger-of rule is what keeps
the composer still while they do: during a handover both are there, one behind the other.

| What happens                       | The panel                                                     | The composer     |
| ---------------------------------- | ------------------------------------------------------------- | ---------------- |
| + with the keyboard up             | in place at once, behind the keyboard, which then slides away | does not move    |
| + with no keyboard                 | slides up from below                                          | rises with it    |
| the field takes focus, in the app  | stays in place under the rising keyboard, then goes at once   | does not move    |
| the field takes focus, no keyboard | slides down — at once in a browser, after 800 ms in the app   | descends with it |
| ×, back, camera, files, a send     | slides down                                                   | descends with it |

"The keyboard is up" at the + is a height injected at the press, or — in the app — the field holding
focus, since Android reports the height only once its keyboard has finished rising. On a focus, the
panel goes 300 ms after the keyboard's height first arrives: the shell sends it from the keyboard's
own events, iOS as the keyboard starts to rise and Android once it is up, so 300 ms is the rise on
one and a margin on the other. A height already there at the focus does not count (it is a keyboard
on its way down), nor does one too small to be a keyboard (`KEYBOARD_MIN_PX` — an accessory bar on
its own, with a hardware keyboard). Past 800 ms with no height, the keyboard is taken not to be
coming.

**A slide moves the panel and the composer on the same frames.** Neither has a CSS transition. Every
slide the panel makes on its own — + with no keyboard, ×, back and Escape, the browser's focus, the
800 ms with no keyboard — runs one `requestAnimationFrame` loop (`utils/slotSlide.ts`) that works out
one position per frame on the photo screens' curve (the kit's `slideEase`, 300 ms) and, in the same
call, writes the panel's `translateY` (the panel's `motion="external"`: it draws no transition and
takes its place when the slot calls `settle()`) and the composer's `--attach-inset`. Two transitions
did not stay together: on iOS WebKit the panel's transform runs on the compositor from its first frame
while the composer's padding is laid out on the main thread a frame later, so the composer trailed the
panel's edge by a frame. A slide asked for while one is running — + then × in quick succession — turns
around from where the first has got to, taking the share of 300 ms its distance is. An instant change
(the keyboard trading places with the panel) writes `--attach-inset` in the commit that makes it, before
anything is painted, and the panel puts itself in place or leaves on its own. Under reduced motion
every change is instant. The keyboard's own changes never go through the loop: they arrive through
`--keyboard-height`, at once, so the composer keeps tracking the keyboard exactly; on iOS the shell
reports the keyboard's final height as its slide starts, and the composer goes there at once, as it
always has.

**The list follows the composer through a slide without rendering the page.** The list's inset is the
composer's measured height, which `useChromeInsets` turns into a render of the whole room each time the
composer's size changes — on every frame of a slide (about 19 renders in 300 ms). For the length of a
slide the page instead hands the composer's resizes to `useChromeInsets`' `followFooter`, which passes
each one to a function of the page's in the resize observer's callback — after layout, before paint —
where the page writes the list's bottom padding straight onto it (the thread also keeps its newest
reply in view, as it does whenever the composer moves). That lands in the very frame the composer
moved, where the render it replaces would have come a frame later. As the slide stops, `followFooter`
measures the composer once, writes that and renders it: one render per slide instead of one per frame.

The panel stacks above the composer's bar (`z-30` against `z-20`): the bar has no surface of its own,
but its bottom padding reaches down over the panel, and a tap there has to land on the panel. The
panel's upward shadow and rounded top are what the composer rests on.

Photos picked in the panel wait above the field whenever some of them are out of sight
(`useChatImageAttach`'s `strip`): once the panel has closed, and while it is open with a pick its recent
row does not hold. The pages render that row inside the composer's bar, before `MessageInput`, and give
it no position of its own: the bar's measured height — the one inset the list follows — grows by the row, and the row
rises with the keyboard because the bar does. The pages render it unconditionally: it opens from
nothing as it fills and folds away as it empties, and it can only fold while it is still mounted. The
8 px above the field is the row's own margin, inside the part that opens and closes, so it folds with
the row rather than on a timing of its own. Like the field's pill, it carries a surface of its own — a
soft rounded card sized to its thumbnails — since the list scrolls on behind the bar
([channels image-send.md](../feature/channels/image-send.md#picking--usechatimageattach)).

## Side insets belong to the shell

Inside the mobile app `--safe-left` and `--safe-right` are always `0px`. The shell pads the WebView itself by the side insets — iPhone Duo's outer
display keeps its status bar on the trailing edge, a phone in landscape has the notch on one side —
so the viewport the web lays out in already starts clear of them, `fixed` and portalled surfaces
included. Nothing here has to read the two variables; a component that does gets 0 rather than
padding the same strip a second time. `--safe-top` and `--safe-bottom` are unchanged: the web still
draws behind the status bar and home indicator and pads for them itself. The shell side is in
`apps/mobile`'s `docs/webview/README.md`.

## The app-width contract (`--app-width`)

`apps/web` runs in a WebView on a phone-class device; the same bundle is also reachable from a
desktop browser through an invite or share link. One rule covers both: every surface fills the
device up to `--app-width` (600px, the mobile tokens in `libs/design-system/tokens/mobile/src/light.css`) and centers past it, with the sides
left as an empty margin.

`--app-width` is **a phone's column, not the widest device**. Every phone is narrower, so on a phone
the column IS the device and nothing changes. Anything wider — an unfolded foldable, iPhone Duo's
inner display, a tablet, a desktop browser — gets the same phone column in the middle and a grey
margin either side, instead of a phone layout stretched across the display. The margin is `body`'s
background (`bg-muted`), shown only past 600px so a phone's overscroll stays white; the column
itself paints `bg-background`.

600 leaves room past the largest phones (430) without the lines of a list or a chat room running
long, and it sits just above the 560px a form of a few fields reads well at, so a form screen
needs no column of its own. It is deliberately not a Tailwind breakpoint, because nothing here
restructures by width: the layout is one column at every size.

Half-open like a book, iPhone Duo's inner display folds down the middle of that column. Nothing
moves off the fold: the column, its tab bar and a notice dialog stay centred across it. Moving them
to the trailing side would push them past the column's edge into the margin.

| Surface                                    | How it gets the cap                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| A route screen in normal flow              | the shell's own `w-full max-w-app mx-auto` — the page declares nothing                                |
| A route screen taken out of flow (`fixed`) | `fixedViewportScreen` (`KeyboardAwareLayout.tsx`) = `fixed inset-0 mx-auto max-w-app`                 |
| A bottom sheet                             | `libs/design-system/primitives`'s `sheet` (`side="bottom"`) — `mx-auto max-w-[var(--app-width,100%)]` |
| A fullscreen / slide-up dialog             | `libs/design-system/primitives`'s `dialog` `fullscreen`/`slide-up` variants — the same cap            |
| A notice dialog                            | `dialog` / `alert-dialog` default variant — its own width, NOT the column (below)                     |
| A global floating bar                      | `FloatingTabBar` (patterns-mobile) reads the same variable directly                                   |

The number lives in exactly one place — `libs/design-system/tokens/mobile/src/light.css`, which
`apps/web/src/styles.css` imports — because everything above it is
either laid out in-flow under the shell (which owns the cap once) or `fixed` and portalled to
`document.body` (which escapes the shell and has to re-declare the cap for itself). The libraries
that re-declare it (`libs/design-system/primitives`, `libs/design-system/patterns/mobile`) are shared with `apps/desktop-web`, so they read
the variable rather than a literal number and fall back to `100%` — a host that never sets
`--app-width` is unaffected.

### The wide column in the desktop window

The Tauri desktop app (`apps/desktop-studio`) loads this same bundle in a window the user can widen. There the
phone column wastes the window, so the web widens it, and only there. At boot `main.tsx` calls
`markWideColumn` (`src/app/runtime/wideColumn.ts`) with the shell's `CHATIC_APP_APPLICATION`; for
`chatic-desktop-tauri` it sets `data-wide-column` on `<html>`, and the mobile tokens raise `--app-width` to 960px
under that attribute. A phone, a tablet, iPhone Duo and a plain browser never get the attribute, so their column
stays 600px. The web decides this itself, so a web deploy changes it without a desktop release.

A column wider than a phone stretches two surfaces past what they were drawn for, so they change once the
attribute is set and the window is wider than 600px (`min-[601px]:[[data-wide-column]_&]:`):

- A bottom sheet (`sheet` `side="bottom"`, and `BottomSheet` on top of it) becomes a centred panel at most 480px
  wide and `min(80vh, 720px)` tall, fading and scaling in instead of sliding up. `BottomSheet` drops its grabber and
  drag to dismiss there (`useWideColumn` from `libs/design-system/primitives`); the overlay, Escape and the close
  button still close it.
- `FloatingTabBar` stops at 480px, so the tabs do not spread across the column.

Below 601px the desktop window behaves like a phone again: the column is the window and sheets slide up from the
bottom. Notice dialogs keep their own width in both.

### The one surface that does not follow the column

A notice dialog — the small confirm/alert card — opts out. A card stretched to a 600px column stops
being a card, so `dialog` and `alert-dialog`'s `default` variant declare a width of their own:

```
--dialog-width: min(311px, calc(100% - 48px), var(--app-width))
```

311px is the design width; `100% - 48px` keeps 24px of breathing room either side once the device
is narrower than that. The third term is the scoping trick and the reason this is safe to put in a
shared library: it reads `--app-width` with **no fallback**, so in a host that declares no app width
the whole declaration is invalid, `--dialog-width` never resolves, and `max-width` falls back to the
original `32rem`. `apps/desktop-web` is therefore untouched by construction rather than by remembering
to check.

The rule only holds while **call sites carry no width of their own**: `tailwind-merge` resolves a
conflicting class in the caller's favor, so a single `max-w-[288px]` left behind silently opts that
one dialog out. `SubscriptionRequiredDialog` is the known exception — it is a hand-rolled portal
rather than a `DialogContent`, so it spells the same expression out and has to be changed alongside.

Bottom sheets do **not** opt out. They follow the column, so on a wide display they rise inside it
rather than across the whole width.

```bash
grep -rn "var(--app-width" libs/design-system/primitives/src libs/design-system/patterns/mobile/src --include='*.tsx' | grep -v test
```

A caller that adds `max-w-full`, `max-w-none`, or `m-0` on top of one of these primitives strips the
cap — `tailwind-merge` resolves the conflicting class in the caller's favor. That is what produced
the original inconsistency this contract replaced (a mobile-width shell next to a full-desktop-width
sheet), and it is the mistake to watch for in a new one.

## Verification

- `libs/design-system/patterns/mobile`: `FloatingTabBar.test.tsx` (active/inactive render, the name drawn on the
  selected tab only, the badge anchored to the icon, `+999` badge clamp, `onSelect`).
- `libs/design-system/assets`: `NavIcons.test.tsx`.
- `apps/web`: navigate `/` ↔ `/mypage` and confirm the nav persists with the active tab switching;
  navigate into `/mypage/account` or a channel room and confirm it hides.
- Resize to a desktop width and open a bottom sheet, a fullscreen dialog, and a `fixed` route side
  by side — all three should share the shell's column, and `document.documentElement.scrollWidth`
  should not exceed the viewport.
- The widths worth checking are 320 (smallest phone), 411 (a Pixel Fold's cover screen), 841 (that
  foldable unfolded), 951 (iPhone Duo's inner display) and 1024. Up to 600 the column fills the
  device; past it the column stops at 600, centers, and the margins either side are grey. A notice
  dialog stays 311 wide throughout.
- Fold and unfold with the message composer holding text. The layout is CSS, and nothing swaps a
  component on width, so the text survives — that is the property to protect when adding anything
  that reads a width in JavaScript.
- The attach panel's slide: record the screen on an iOS device or simulator while pressing + and ×
  with no keyboard up. In every frame the composer's pill and the panel's top edge should have moved
  together, 8 px apart (until the composer comes to rest above the home indicator as the panel goes).
  `apps/web` tests: `useAttachPanelSlot.test.ts`, `utils/slotSlide.test.ts`,
  `ui/hooks/useChromeInsets.test.tsx`.

## Further reading

- [architecture README](../README.md) — the three rings, and why `shared` (which includes
  `ui/layouts/`) never imports a feature.

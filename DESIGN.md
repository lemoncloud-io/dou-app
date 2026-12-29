# Design

The visual system the three clients draw with, and where each value lives in code.
`PRODUCT.md` owns brand personality, principles and anti-references; this file does not
repeat them, it says how they land in pixels. When a value here disagrees with the code,
the code and the Figma node it cites win, and this file is what gets fixed.

Priority: `apps/desktop-web` and `apps/web` first. `apps/block-kit-builder` inherits the
desktop theme and is covered where it differs.

## Sources of truth

| Source                                           | What it settles                                                                                                                                                                    |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Figma "DoU PC" (`RZY1z3I2t9hUTIgiXpI8nL`)        | Desktop shell, colors, chat layout. Reference nodes: `187-3` (main chat, image upload), `247-10714` (light theme), `254-541` / `259-566` (dark theme), `75-53` (Block Kit Builder) |
| Figma mobile design system                       | `apps/web` screens, cited per component inside `libs/design-system/*/mobile` (node ids in the source comments)                                                                     |
| `libs/design-system/tokens` (common, `desktop/`) | Desktop token values, light and dark, hex of the Figma source beside each. Imported by `apps/desktop-web/src/styles.css`                                                           |
| `libs/design-system/tokens` (common, `mobile/`)  | Mobile web token values, read by `apps/web`                                                                                                                                        |
| `apps/block-kit-builder/src/styles.css`          | Same token names as desktop-web, sage-tinted values, plus `syntax.css` for the payload editor                                                                                      |
| `apps/*/tailwind.config.js`                      | Token to utility mapping, type scale, radius, shadows, motion                                                                                                                      |

Figma variables read from node `187-3` (the desktop palette):

| Figma name                    | Hex       | Where it lands                                                   |
| ----------------------------- | --------- | ---------------------------------------------------------------- |
| `main color/GR1`              | `#B0EA10` | `--primary` on every surface. The only hue in the system         |
| (GR2, referenced in comments) | `#90C304` | `--main-accent`: the desktop toast's success check               |
| `blue_bk`                     | `#102346` | `--brand-ink` (web): avatar badge, active send, my bubble        |
| `gray_blue`                   | `#E4EAEC` | `--avatar-stroke` (web): photo/person avatar stroke              |
| `Solid/Secondary/BK_50`       | `#F4F5F5` | `--secondary`, `--muted`, `--accent` hover, `--avatar-ring`      |
| `BK_100`                      | `#EAEAEC` | `--border`, `--hairline`, `--input-border` (web)                 |
| `BK_300`                      | `#CFD0D3` | `--control-idle`, `--toast-muted`                                |
| `BK_400`                      | `#BABCC0` | `--placeholder` (web)                                            |
| `BK_500`                      | `#9FA2A7` | dark `--label` (web). Desktop's `--placeholder` is a step darker |
| `BK_600`                      | `#84888F` | `--description`: timestamps, sub text                            |
| `BK_700`                      | `#53555B` | `--label` (web), `--dialog-subtitle` (desktop)                   |
| `BK_800`                      | `#3A3C40` | `--label` (desktop), `--rail-foreground`, `--focus-border` (web) |
| `BK_900`                      | `#222325` | dark toast text                                                  |
| `Colors/Green`                | `#34C759` | not tokenised                                                    |
| `Colors/Orange`               | `#FF9500` | `--favorite` (desktop star)                                      |
| `Colors/Pink`                 | `#FF2D55` | `--badge-unread` (desktop), `--point-pink` (web)                 |

## Surfaces

Three clients, one engine (`libs/runtime/core`). Presentation is rebuilt per platform.

| App                      | Shape                                                                              | Theme file                                     | Kit                                                                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop-web`       | Slack-style desktop, Electron shell in `apps/desktop`                              | desktop tokens via `styles.css`                | `libs/design-system/primitives` (shadcn/Radix) + `libs/design-system/chat/core`                                                            |
| `apps/web`               | Phone-class mobile web inside a React Native WebView, fills a phone, caps at 600px | mobile tokens via `styles.css`                 | `libs/design-system/*/mobile` (Figma mobile system) + `libs/design-system/primitives` underneath overlays + `libs/design-system/chat/core` |
| `apps/block-kit-builder` | Three-pane authoring tool for Block Kit messages                                   | desktop token set, sage-tinted, + `syntax.css` | `libs/design-system/primitives` + `libs/design-system/chat/core`                                                                           |

`libs/design-system/chat/core` is the one message renderer. It asks for semantic classes (`text-body`,
`bg-bk-well`, `border-bk-hairline`); every app imports the same `--bk-*` group, whose greys follow the host and whose
link, mention and code colours are the builder's, so a preview in the builder cannot drift from a real message.

## Color

### One hue

Lime `#B0EA10` is the brand and the only chromatic accent. It means active selection,
unread, primary action. It is never decoration. Every other color is a neutral from the
BK ramp, plus three fixed signals: pink for unread counts, orange for the favorite star,
red for destructive and failed.

### Lime as fill versus lime as ink

White on `#B0EA10` is 1.6:1, so:

- **Fill**: `bg-primary text-primary-foreground` (dark ink on lime). Buttons, active tiles.
- **Text on light surfaces**: `text-primary-ink`, a darkened lime that clears 4.5:1
  (desktop light `76 80% 26%`). Mentions, active glyphs.
- **On dark surfaces** the fill already reads as text, so `--primary-ink` equals
  `--primary`.

Composer mention chips resolve to `primary-ink`, never `primary`; Block Kit mentions use `--bk-mention`. The kit's `link`
button variant is `primary-ink` and underlined at rest; a checked Switch keeps the lime
fill but takes a `primary-ink` edge and a `primary-foreground` thumb, so its state does
not rest on the fill's 1.44:1 against white.

### Control edges versus hairlines

A control's boundary is held to 3:1 against its ground (WCAG 1.4.11): a text field, the
composer box, an unselected option, the Switch's off track all take `border-control-border`
(`--input-border` points at it for the kit `Input`). A selected option's edge is
`border-primary-ink`. Dividers and cards carry no state and keep the `--border` hairline;
making them 3:1 would draw a grid over the whole shell.

**Links are not the accent.** On desktop a URL in message text takes `text-link`
(`--link`, light `217 72% 38%` at 7.59:1 on white, dark `212 90% 72%` at 6.84:1 on the
dark pane) and is underlined at rest. Sharing the accent made a link and a button the
same colour, which spends the one thing the accent is for, and colour alone cannot carry
"this is a link" inside body text (WCAG 1.4.1). Mobile web already read links as blue
(`--point-blue` `#2A7EF4`); desktop's is a darker blue because that one measures 3.6:1 on
white, under the body-text floor. Block Kit links take `--bk-link` when the card has no
accent, the builder's blue in every app. A webhook card whose sender gave a `color` overrides it: its links take the
card's accent (`--block-kit-link`, computed per theme to 4.5:1 — see the renderer below). Block
links still underline only on hover: underlining them at rest would change every message on
mobile, which is a separate decision.

### Desktop palette (light, from Figma `247-10714`)

| Token                                  | HSL            | Hex / role                                                           |
| -------------------------------------- | -------------- | -------------------------------------------------------------------- |
| `--background`                         | `0 0% 100%`    | main pane                                                            |
| `--foreground`                         | `0 0% 10%`     | `#1A1A1A`                                                            |
| `--rail`                               | `0 0% 96%`     | `#F5F5F5` cloud rail                                                 |
| `--rail-elevated`                      | `0 0% 100%`    | place rail                                                           |
| `--sidebar`                            | `0 0% 100%`    | channel list panel                                                   |
| `--secondary` / `--muted` / `--accent` | `180 5% 96%`   | `#F4F5F5` chips, hover                                               |
| `--muted-foreground`                   | `218 5% 40%`   | darker than BK_600 (3.6:1); 4.5:1 on hover and composer tints too    |
| `--border` / `--hairline`              | `240 5% 92%`   | `#EAEAEC`                                                            |
| `--input`                              | `240 6% 90%`   | `#E5E5E8` composer box                                               |
| `--control-border` / `--input-border`  | `220 5% 52%`   | edge of a field, an option, the Switch's off track (3.83:1 on white) |
| `--well`                               | `0 0% 96%`     | search bar, code block ground                                        |
| `--destructive`                        | `358 80% 44%`  | deeper than Figma `#FF3B30` (3.58:1 as text and as a fill), ADR-0133 |
| `--warning`                            | `38 92% 50%`   | connecting banner                                                    |
| `--badge-unread`                       | `349 100% 59%` | `#FF2D55`                                                            |
| `--link`                               | `217 72% 38%`  | URLs in message text (7.59:1 on white)                               |
| `--favorite`                           | `35 100% 50%`  | `#FF9500`                                                            |
| `--toast`                              | `220 7% 14%`   | `#222325` BK_900, always dark; neutral, not a navy of its own        |

### Desktop palette (dark, from Figma `254-541` / `259-566`)

Warm near-neutral grays, same lime.

| Token                                                     | Hex                                                                                 |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `--background`                                            | `#252624` main pane                                                                 |
| `--card` / `--sidebar` / `--rail-elevated` / `--elevated` | `#2E2F2D`                                                                           |
| `--rail` / `--muted` / `--secondary` / `--well`           | `#121312`                                                                           |
| `--foreground`                                            | `#EBEBE8`                                                                           |
| `--accent` (hover)                                        | `#38393A`                                                                           |
| `--border` / `--hairline`                                 | `#424540`                                                                           |
| `--input`                                                 | `#3D3E3C`                                                                           |
| `--control-border` / `--input-border`                     | `90 2% 55%` control edges (4.10:1 on a card)                                        |
| `--focus-border`                                          | `#B0EA10` (composer focus is the lime itself on dark; light mode uses the ink lime) |
| `--link`                                                  | `212 90% 72%` URLs in message text (6.84:1 on `#252624`)                            |
| `--toast`                                                 | `#F4F5F5` light card, dark text                                                     |

### Mobile web palette

Cool neutrals (hue 220), radius 0.75rem. Eighteen theme knobs and the tokens derived from them
([ADR-0421](./docs/adr/0421-mobile-colours-are-eighteen-theme-knobs-and-block-kit-keeps-its-own.md)): `--brand`
`#102346` navy fills avatars and send, `--brand-glyph` draws navy icons and text, `--link` `#2A7EF4` is the link blue,
`--notice` the unread red, `--mention` the mention orange. My bubble follows `--brand`, the peer bubble `--muted`.
Dark theme is pure neutral (`0 0% 11%` ground, `0 0% 14%` card) with the navy at `215 50% 40%` and the glyph at `215 48% 78%`.
Values in `libs/design-system/tokens/mobile/src/`, derivation in `apps/web/src/app/ui/theme/buildTheme.ts`.

### Builder palette

Same tokens as desktop, but sage-tinted (hue 90 to 130, low chroma) so the neutral
ground coheres with the lime, and the rails are deep sage-dark instead of light. The
payload editor adds three code hues (`--code-key` violet, `--code-string` lime,
`--code-literal` amber) in `syntax.css`. Strings carry the brand colour on purpose:
they are the message's actual words.

### Rules

- No raw hex in components. Every colour is `hsl(var(--token))` through a Tailwind
  class. The one exception is `avatarStyle`, which derives a per-user hue and reads
  `--avatar-l` / `--avatar-fg` for lightness.
- No `gray-*`, `amber-*`, `slate-*` utilities. Depth comes from `elevated`, `well`,
  `hairline`; warnings from `warning`.
- A shadow is tinted (`--shadow-color`), never flat black.
- Text under 4.5:1 is not text. Placeholders are held to 4.5:1 as well.

## Typography

**Pretendard**, weights 400 / 500 / 600 / 700 / 800, with the system stack as fallback. `apps/web` and
`apps/desktop-web` load it from their own origin as `DoU Pretendard` and never use a copy installed on the
device; both set it on `html` through `--font-ui`. Web downloads the parts its text needs, desktop one full
file ([why](./apps/web/docs/shell/build-and-test-config.md#fonts)). `apps/block-kit-builder` uses the system
stack. Antialiased.

### Desktop scale (`apps/desktop-web/tailwind.config.js`)

Hierarchy comes from weight and tracking, not only size.

| Class           | Size / leading | Tracking | Weight | Used for                        |
| --------------- | -------------- | -------- | ------ | ------------------------------- |
| `text-display`  | 24 / 30        | -0.024em | 800    | onboarding, empty hero          |
| `text-headline` | 20 / 28        | -0.012em | —      | drop overlay, large initials    |
| `text-title`    | 18 / 26        | -0.017em | 700    | conversation title, dialogs     |
| `text-heading`  | 15 / 22        | -0.009em | 600    | section heads, empty-state lead |
| `text-lead`     | 16 / 24        | -0.006em | —      | message author, sidebar place   |
| `text-body`     | 15 / 23.2      | -0.003em | 400    | message text, composer          |
| `text-callout`  | 14 / 20.8      | -0.002em | 400    | rows, secondary copy            |
| `text-caption`  | 13 / 17.6      | 0        | 400    | timestamps, hints               |
| `text-micro`    | 11.5 / 15.2    | 0        | 400    | edited marker, date pill        |
| `text-tiny`     | 11 / 16        | 0        | —      | unread pill, keycaps            |
| `text-nano`     | 10 / 14        | 0        | —      | small-avatar initials, gutter   |
| `text-overline` | 11 / 16        | +0.08em  | 600    | uppercase labels                |

A dash in the weight column means the step sets none, and the component picks it. No
component uses an arbitrary `text-[Npx]`; a new size is a new step here, registered in
`libs/design-system/primitives/src/utils/index.ts` so `cn()` keeps it apart from text colors. Desktop
components use these steps only, not Tailwind's `text-xs`…`text-2xl`, and take tracking
from the step rather than an arbitrary `tracking-[…]`.

Component-level details, measured against Figma:

- Pane headers share one contract (`PANE_HEADER` in `shared/components/paneHeader.ts`): 56px tall with a hairline. The conversation title is `text-title` (18px/700); a side panel's title is one step down at `text-heading`, so no panel outranks the conversation.
- Message author: `text-lead` bold, tracking -0.005em. Time beside it: `text-caption` medium, tabular
  nums, `text-description`.
- Sidebar action rows: `text-callout`, tracking -0.01em, `text-label`. The sidebar place
  name is `text-lead` semibold, below the conversation title.
- Unread pill: 11px semibold, tabular nums, in an 18px pill. Only DM rows count (reply debt); channel rows, place tiles and cloud tiles show a dot.
- Avatar fallback initial: `text-caption` semibold in a 36px avatar.

### Mobile web scale (`libs/design-system/tokens/mobile/src/scale.css`)

Nine sizes ([ADR-0475](./docs/adr/0475-mobile-sizes-corners-and-shadows-come-from-one-scale.md)). A step sets size and line
height; the component picks the weight. Body is 16px here because a message bubble already uses 16px, and block text
must not read smaller than the bubble beside it. Screens are moving to these steps; `rawSizes.test.ts` counts what is
left, and new code uses a step.

| Class           | Size | Line height | Used for                            |
| --------------- | ---- | ----------- | ----------------------------------- |
| `text-micro`    | 11   | 1.5         | badges, the smallest marks          |
| `text-tiny`     | 12   | 1.5         | times, author names                 |
| `text-caption`  | 13   | 1.5         | secondary lines, hints              |
| `text-footnote` | 14   | 1.5         | labels, medium buttons              |
| `text-callout`  | 15   | 1.5         | rows                                |
| `text-body`     | 16   | 1.5         | messages, block text, large buttons |
| `text-heading`  | 18   | 1.5         | section and sheet titles            |
| `text-title`    | 20   | 1.35        | screen titles                       |
| `text-display`  | 24   | 1.375       | the first line of a flow            |

`text-overline` is 12px uppercase with wide tracking, for the block renderer.

Fixed: page header title 17px semibold; bubble text 16px, line-height 1.28, tracking
-0.08px; author name `text-xs` muted above a peer bubble; button labels 14px (md) and
16px (lg) semibold.

## Spacing, radius, elevation

- Tailwind's 4px grid. Desktop main pane gutters are 24px (`px-6`), sidebar 16px
  (`px-4`), builder pane headings 16 / 12.
- **Radius**: `--radius` is 0.5rem on desktop and builder, 0.75rem on mobile web.
  `rounded-lg` = radius, `md` = radius − 2, `sm` = radius − 4. Fixed radii: cloud rail
  tiles 14px, the desktop composer box 16px, mobile bubbles 18px with the sender-side top corner squared, mobile buttons
  full pill, mobile cards `rounded-2xl`.
- **Mobile corners** all follow `--radius`: `sm` 8, `md` 10, `lg` and `xl` 12, `tile` 14, `2xl` 16, `bubble` 18, `panel`
  20, `3xl` 24.
- **Mobile shadows**: `shadow-soft` a resting card, `shadow-float` a floating bar, `shadow-raised` a small lifted part,
  `shadow-dock` a sheet from the bottom edge, `shadow-popup` a menu or dialog.
- **Elevation** (desktop, builder): three named shadows, low opacity, tinted.
  `shadow-raised` for a card on the ground, `shadow-overlay` for popovers and menus,
  `shadow-well` inset for a recessed control. Nothing else casts a shadow.
- **Layering** is done with surface tokens, not shadows: `bg-elevated` above
  `bg-background` above `bg-well`, separated by `border-hairline`. Cards only when
  elevation is the right affordance, never nested.
- Overlays: `bg-overlay/…` scrim; dialog and sheet content on `bg-popover`. Marks drawn
  on the scrim (an image's "+n", its upload spinner) use `on-overlay`. No glass: nothing
  in the desktop client blurs what is behind it.
- **Stacking** (desktop): one named scale in `tailwind.config.js`, no numeric `z-*`.
  `z-raised` (a toolbar or sticky label above its own row), `z-float` (pills, the mention
  list and a drawer's scrim over a pane), `z-overlay` (the drop zone over a whole pane),
  `z-drawer` (a panel or drawer laid over its neighbour), `z-toast` (toasts: over every
  pane, under an open dialog), `z-popover` (fixed to the viewport, level with ui-kit's
  dialogs and menus at 50), `z-alert` (the toast viewport while an error toast shows, over
  an open dialog; see `apps/desktop-web/docs/shell/layering.md`).

## Layout

### Desktop shell (`DesktopLayout.tsx`, Figma `187-3`)

```
[ cloud rail ][ place rail ][ channel sidebar | drag ][ main pane ][ trailing panel ]
```

| Region          | Code                                                                                                                              | Figma                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Cloud rail      | `w-rail` = 68px, `bg-rail`, 48px tiles at 14px radius, user menu pinned bottom                                                    | 80px "Icon Rail", 48px tile                                              |
| Place rail      | 68px, `bg-rail-elevated`, only when the cloud has places                                                                          | 80px "Workspace Rail", 48px active / 40px inactive tiles with 12px label |
| Channel sidebar | default 286px, drag 200 to 480, persisted in `chatic.sidebar.width`; `bg-sidebar`, hairline both edges                            | 286px "Channel List Panel", 16px inset                                   |
| Sidebar header  | place name, pill search 41px tall on `bg-well`, four 36px action rows (profile, notifications, activity, saved), hairline         | same                                                                     |
| Channel row     | 36px tall, `#` or 24px avatar leading, star or 18px unread pill trailing, section header 43px with chevron and `+`                | same                                                                     |
| Main header     | 56px, hairline bottom, `#` + `text-title` + member count chip, three 36px bordered icon squares (star, search, more)              | same                                                                     |
| Message row     | 36px avatar, 16px name + 13px time, body `text-body`, hover `bg-accent/70` with a floating toolbar                                | 35px avatar                                                              |
| Composer        | `bg-background` box, `control-border` edge, 16px radius; rows: formats (28px buttons), text, actions (32px; send on the right)    | 121px box, 24px gutters                                                  |
| Trailing panels | resizable, every panel opens at `PANEL_WIDTH` 360 and remembers its own drag; below 1280px it covers the chat (scrim, chat inert) | —                                                                        |

The rail width difference (68 versus 80) is a deliberate code choice shared by
`DesktopLayout` and `AppShellSkeleton` through the `w-rail` token, so the boot skeleton
cannot drift from the shell. Change it in one place or not at all.

### Mobile web shell (`UnifiedLayout.tsx`, ADR-0011)

- `w-full max-w-app mx-auto`: fill the device, cap at `--app-width` 600px — a phone's column.
  Wider displays (an unfolded foldable, iPhone Duo's inner display, a tablet) keep that column
  centred with a grey `bg-secondary` margin either side, not a stretched phone layout.
  Overlays are portalled out of the shell, so `libs/design-system/primitives` and `libs/design-system/*/mobile` re-read
  the same variable.
- Main tabs (`/`, `/mypage`) scroll the page and get the floating bottom nav. Detail
  routes are `h-dvh overflow-hidden` and own their scroll.
- **PageHeader**: 48px minimum, centred 17px title, back chevron left, glass fill
  (`bg-white/[0.32] backdrop-blur-xl`) that owns the top safe-area inset itself.
- **FloatingTabBar** (`libs/design-system/patterns/mobile`, Figma `5780:17209`): a 62px glass pill that hugs
  its tabs, centred over the column 18px above the safe area. The selected tab is a tinted
  capsule with its filled icon and name; the others are their line icon alone, 72px each.
  Glyphs are `--nav-ink` `#1C274C`; unread badge on Chat. The glass is CSS only (frost,
  saturation, lit rims), the same on iOS and Android — see `apps/web/docs/shell/layout-shell.md`.
  Sits over content; the page pads its bottom.
- Safe areas and keyboard come from native-injected variables: `pt-safe-top`,
  `pb-safe-bottom`, `pb-keyboard`.

### Builder (`BuilderLayout.tsx`, Figma `75-53`)

Compose · Message · Payload as three columns above `lg`, tabs below. Outer panes drag;
the message pane takes what is left and holds the only lit surface (`bg-elevated` stage
on a `bg-well` ground) so the message reads as figure against ground. A Desktop / Mobile
toggle sets the stage width. Figma frames it at 1920 with a 88px top bar and panes of
327 / 736 / 777.

## Components

### `libs/design-system/primitives` — primitives (shadcn on Radix)

accordion, alert, alert-dialog, avatar, badge, breadcrumb, button, card, checkbox,
command, context-menu, dialog, dropdown-menu, input, label, pagination, popover,
scroll-area, select, separator, sheet, skeleton, switch, table, tabs, textarea, toast,
tooltip. Shared by desktop-web and web. `Button` variants: default (lime),
destructive, outline, secondary, ghost, link; sizes default 36px, sm 32, lg 40, icon 36.

Every lib that ships markup is named by path in the app's Tailwind `content`, because
the nx glob helper returns nothing under plain `vite build` (see the project CLAUDE.md).

### `libs/design-system/*/mobile` — mobile system, three layers

resources (`libs/design-system/tokens/mobile` and `libs/design-system/assets`: tokens, `Icon*`
aliases, brand assets) → components (`libs/design-system/components/mobile`: Button family, Badge
family, TextField / SearchInput / MessageInput, MessageBubble, avatars, toast) →
patterns (`libs/design-system/patterns/mobile` and `libs/design-system/chat/mobile`: AppHeader, ChatRoomHeader, ModalTopBar, BottomSheet, AlertDialog,
ListSection, ListRow, FloatingTabBar, MessageRow, DateDivider, EmptyState). Stateless,
slot based, i18n-agnostic, tokens only. Button system is `solid | outline | ghost` ×
`green | black | gray`, full pill, 50px tall at md / lg. Details in each package's README.

### `libs/design-system/chat/core` — the message renderer

`BlockKitMessage` plus `messageClasses.ts`: bold, inline code on `bg-well`, code block
with hairline border, quote with a lime left rule, mention `bg-primary/10
text-primary-ink`, self-mention `bg-warning/30`. The desktop composer imports these same
classes so what you type is what readers see.

A webhook card adds three things from the message's `source$`, outside the blocks: a type badge
over the first line (a 12px bold pill in capitals — the design's ERROR red `#FF4C35` on
`#FDECEC`, ATTENDANCE green `#43946C` on `#E4F0EA`, the shared `--warning` amber, a sender's hex,
or `bg-well` / `text-label` grey), the accent colour every link in the card takes, and a "View
source" link as the card's last line. Colours are computed in `cardAccent.ts` and reach the card as
CSS variables, never as the sender's value; they are fitted to reference grounds a step past
every app's `--card` (light `#F7F7F7`, dark `#333333`), so a `--card` that moves past them breaks
the 4.5:1 guarantee.

### Desktop shared shapes

- `HEADER_ICON_BUTTON`: 36px square, hairline border, `hover:bg-accent`.
- `SIDEBAR_ACTION_ROW`: full-width 14px row, `text-label`, hover to foreground.
- `ResizablePanel` + `PanelResizeHandle`: keyboard-resizable, `aria-valuemin/max`.
- `Skeleton` / `AppShellSkeleton`: boot placeholder mirroring the real shell.
- `ConnectionBanner`, `UpdateBanner`, `Hint` (ink: `bg-foreground text-background`, never
  the lime), `ProfileCard` popover (256px, a plain `bg-muted` band over the avatar).

## Icons

`lucide-react` everywhere, 16px in rows and chips, 18px in header buttons, 24px in
mobile navigation. `libs/design-system/*/mobile` components do not import lucide directly (the error screens in
`libs/design-system/patterns/mobile/src/error/` are the exception); they use
the `Icon*` aliases in `@chatic/design-system-assets`,
which also hold the custom duotone glyphs
(thread, pin, gallery-add, tier icons) and the DoU brand mark. Figma draws the rail
icons from a bold "Solar" style set; in code they are the lucide equivalents.

## Motion and interaction

- **Focus**: `.focus-ring` on every interactive element — a 2px background gap then a
  ring in `--focus-ring` (the ink lime in light mode, the fill lime in dark: 3:1 or more
  on the pane), visible only on `:focus-visible`. Every focus indicator uses it; the
  token pairs are checked by `apps/desktop-web/src/tokenContrast.spec.ts`. `libs/design-system/primitives`'s
  Button, Switch and dialog close button draw the same geometry (`ring-2` behind a 2px
  `ring-offset-background` gap) from `--ring`, which points at `--focus-ring`.
- **Press**: `.tactile` scales to 0.97 over 140ms with `ease-tactile`
  (`cubic-bezier(0.16, 1, 0.3, 1)`). Transform only, no layout. In
  `apps/desktop-web` it goes through Tailwind's scale, so a control placed with a translate utility
  stays under the pointer while pressed.
- **Transitions**: colour changes use `transition-colors ease-tactile`. Panels animate
  width with `duration-200`.
- **Keyframes**: slide-in / slide-out (300ms), fade (200ms), `cloud-bounce` (600ms) for
  the rail tile on switch. `tailwindcss-animate` for Radix enter / exit.
- **Motion tokens** (mobile web): `duration-fast|base|slow` (150 / 220 / 320ms) and
  `ease-standard|emphasized|spring|sheet`, from `libs/design-system/tokens`, mirrored for WAAPI as
  `MOTION_DURATION_MS` and `MOTION_EASING` in `@chatic/design-system-patterns-mobile`, with
  `usePresence` and `useFlipList` (ADR-0423).
- **Reduced motion**: on desktop and in the builder, a global `prefers-reduced-motion: reduce` block
  collapses every animation and transition to 0.01ms. Nothing is gated on a transition finishing. The
  mobile web has no such block: CSS motion carries `motion-reduce:` variants, and script motion asks
  `prefersReducedMotion()` before it starts.
- Targets: 36px minimum, 40px for primary controls. An isolated control that must look smaller takes `hit-target`, which grows only its hit area.
- **Hover-revealed controls** (desktop): a control that waits for hover takes
  `hoverReveal(scope)` (`shared/utils/hoverReveal.ts`) under a `group/<scope>` parent. It
  hides only on devices that can hover, and shows while the pointer or focus is anywhere
  in its group. The message toolbar is the one exception: it also slides in, and stays
  up while something it opened (the emoji grid, a dialog) is on screen.

## State vocabulary

| State                 | Desktop                                                                       | Mobile web                                                                     |
| --------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Unread channel        | 18px pink pill with the count, or an 8px pink dot when only presence is known | `#F41F52` badge on the Chat tab (ADR-0011), `--point-pink` count pill in lists |
| Unread in a rail tile | 8px lime dot with a `ring-sidebar` cutout                                     | —                                                                              |
| Favorite              | orange filled star, trailing                                                  | —                                                                              |
| Draft                 | muted glyph trailing the name                                                 | —                                                                              |
| Mine vs theirs        | same row shape, author resolved from profile                                  | navy bubble right / gray bubble left                                           |
| Sending / failed      | row at 50% opacity, then `text-destructive` caption with retry                | spinner, then red alert icon with retry                                        |
| Connecting            | amber pill in the header with a pulsing dot                                   | —                                                                              |
| Empty                 | 56px `bg-muted` glyph tile, heading, caption, one action                      | `EmptyState` composite                                                         |
| Loading               | `Skeleton` rows matching the final layout                                     | `RoomSkeleton`                                                                 |

Unread is derived client-side, never read from the server's lagging count (rule in the
project CLAUDE.md). Optimistic writes render at once; nothing flashes a stale value.

## Theme

- Light is the default on every surface. Dark is the `.dark` class on `html`.
- Desktop and builder switch through `libs/design-system/theme` (`ThemeProvider`, `useTheme`).
  `apps/web` reads `usePreferenceStore` and syncs the native shell (ADR-0054); its shell
  pins `colorScheme: light` on the layout root.
- Every token is defined in both blocks. A colour that exists only in one theme is a bug.
- Desktop toasts invert: dark card on light theme, light card on dark theme. The mobile web
  snackbar is one grey in both themes — BK_800 `#3A3C40` — so it reads as the same bar on a light
  page and stays raised over the dark `#1c1c1c` background (ADR-0418).
- The mobile web snackbar (`Toaster`) is bottom-anchored, 16px above the safe area, the keyboard or
  any bar a screen pins to the bottom (`--toast-lift`), and is swiped down to dismiss (ADR-0160).
- Its tone sits in a 26px tinted badge: lime check for done, `--toast-danger` `#FF7A7A` warning for
  an error, grey info otherwise. An error or a snackbar with an action stays 4 seconds instead of 3, shows a close button, and
  clips its description at two lines. An action reads as a lime chip (ADR-0418).
- Desktop toasts (`AppToaster`) drop the kit's edge bar: a capsule sized to its text, 12px from
  the top over the header's empty middle, with the icon alone carrying the tone.

## Do / Don't

**Do**

- Reach for the semantic token first (`text-muted-foreground`, `bg-well`,
  `border-hairline`); reach for the fixed-size utility only where the Figma spec fixes
  a pixel value, and cite the node in a comment.
- Put a new colour in `libs/design-system/tokens` (both themes, in the form factor that uses it, or
  the common files when mobile and desktop share the value) and in that layer's colour map in the
  same commit.
- Give a new control `focus-ring tactile` and a 36px target.
- Render message bodies through `libs/design-system/chat/core`; extend `messageClasses.ts` rather than
  restyling in the app.
- Add a test beside any new mobile design-system component.

**Don't**

- Use lime as text on a light surface without `primary-ink`.
- Add a second accent hue, a gradient, a glow, or a decorative shadow.
- Hardcode a gray, a hex, or a rail / sidebar width outside the token.
- Nest a card in a card. Separate with a hairline or spacing instead.
- Read a Figma value into `apps/desktop-web` by copying from `apps/web`; the two scales
  differ on purpose (15px vs 16px body, 0.5rem vs 0.75rem radius).

## File index

| Concern                             | Path                                                                                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brand, principles, a11y commitments | `PRODUCT.md`                                                                                                                                                                                      |
| Desktop tokens                      | `libs/design-system/tokens/{src,desktop/src}/`, imported by `apps/desktop-web/src/styles.css` and `apps/desktop-web/tailwind.config.js`                                                           |
| Desktop shell                       | `apps/desktop-web/src/app/features/chat/components/DesktopLayout.tsx`, `CloudRail.tsx`, `PlaceRail.tsx`, `SidebarHeader.tsx`, `ChannelList.tsx`, `ChatPane.tsx`, `MessageRow.tsx`, `Composer.tsx` |
| Desktop shared styles               | `apps/desktop-web/src/app/features/chat/components/{sidebarStyles,headerStyles}.ts`, `apps/desktop-web/src/app/shared/components/`                                                                |
| Mobile tokens                       | `libs/design-system/tokens/{src,mobile/src}/`, imported by `apps/web/src/styles.css`, `apps/web/tailwind.config.js`                                                                               |
| Mobile shell                        | `apps/web/src/app/ui/layouts/UnifiedLayout.tsx`, `apps/web/src/app/ui/components/{PageHeader,BottomNavigation}.tsx`                                                                               |
| Mobile kit                          | `libs/design-system/components/mobile/docs/guide/README.md`                                                                                                                                       |
| Builder                             | `apps/block-kit-builder/src/{styles,syntax}.css`, `apps/block-kit-builder/src/app/layout/BuilderLayout.tsx`                                                                                       |
| Primitives                          | `libs/design-system/primitives/src/components/ui/`                                                                                                                                                |
| Message renderer                    | `libs/design-system/chat/core/src/{BlockKitMessage.tsx,messageClasses.ts}`                                                                                                                        |
| Theme switch                        | `libs/design-system/theme/src/`, ADR-0054                                                                                                                                                         |
| Layout decisions                    | `docs/adr/0011-*.md` (mobile shell), `0014` / `0021` / `0023` / `0024` (Figma refinements), `0083-desktop-favorites-*`                                                                            |

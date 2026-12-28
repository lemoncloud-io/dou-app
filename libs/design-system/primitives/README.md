# @chatic/design-system-primitives

**The repo's generic component library: 21 shadcn/ui primitives and the `cn` class merger.** Every
file under `src/components/ui/` is the output of `npx shadcn@latest add <name>`, styled from the
semantic Tailwind tokens the host app declares. Four projects render them — two web apps, the shared
error and fallback screens, and the DoU mobile design system (`libs/design-system/*/mobile`), which builds on
top of them.

It is not the DoU design system. That is [the mobile design system](../components/mobile/docs/guide/README.md), and the line
between the two is [the first thing to get right](#the-boundary-with-the-mobile-design-system).

## Purpose

This lib decides **behaviour** — focus trap, portal, dismiss, ARIA wiring, keyboard nav — and leaves
**appearance** to whoever renders it. It owns no state, no data and no copy. The strings a user
hears on every screen are required from the caller — the dialog and sheet close button's
`closeLabel`, and the `Toaster` region's `label` and error close button's `closeLabel` — because an English default there was the one
English word a Korean screen reader still read out. Open/selected state belongs to the host.

**The package has two import paths, and they are moving to one.** The entry, `@chatic/design-system-primitives`
(`src/index.ts`), exports `cn` and the 17 primitives `apps/desktop-web` renders. A component is
also still reachable at its own path, `@chatic/design-system-primitives/components/ui/<name>` — the path
`components.json` encodes, so the generator can overwrite one file without touching the rest.
ADR-0377 makes the entry a package's only public surface, so the deep path is on its way out:

- `apps/desktop-web` imports this package through the entry only, and lint refuses a
  `@chatic/design-system-primitives/*` import there (`no-restricted-imports` in the root `eslint.config.mjs`).
  Its specs still `vi.mock` the deep paths (`components/ui/use-toast`, `components/ui/avatar`):
  a mock names the resolved file, which the entry re-exports, so it works only while the
  `@chatic/design-system-primitives/*` path alias in `tsconfig.base.json` does.
- `apps/web` and the mobile design system (`libs/design-system/*/mobile`) still import components by deep
  path; `apps/block-kit-builder` and `libs/design-system/chat/core` take `cn` alone, through the entry.

```bash
grep -rn "@chatic/design-system-primitives" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

**`package.json` says `"sideEffects": false`, and the entry depends on it.** Rollup counts a
top-level `forwardRef` call and a `displayName` assignment as side effects, so without the flag every
app that imports anything from the entry — `cn` alone included — bundles all 17 primitives and the
Radix packages under them. Measured when the entry grew: block-kit-builder +143 KB of JavaScript,
admin +92 KB, web +25 KB; with the flag, admin is byte-identical and the others within a few bytes or
smaller. No file here runs anything on import (module state in `use-toast.ts` and `toaster.tsx` is
plain declarations reached through their exports), and none may start to.

`cn` has one import path, the entry. `components.json`'s `utils` alias points there too, so a
generated component imports it the same way as everything else.

This lib does **not** own the tokens its classes resolve against. `bg-surface`, `text-main-accent`
and the rest are declared in each host's `tailwind.config.js` and `styles.css` — see
[Tokens the host must declare](#tokens-the-host-must-declare). It ships no Tailwind config, no CSS,
no provider and no tests.

## The boundary with the mobile design system

**A component belongs here when more than one app could name it without saying "DoU", and in
the mobile design system (`libs/design-system/*/mobile`) when it only makes sense inside a DoU mobile screen.** `Sheet` is a sheet anywhere;
`BottomSheet` — drag handle, safe-area inset, keyboard-aware footer — is that app's sheet. The full
comparison of the two kits is canonical in
[the mobile design system](../components/mobile/docs/guide/README.md#the-boundary-with-libsdesign-systemprimitives); this section states only
what the rule costs on this side.

The dependency runs **one way: the mobile design system imports `primitives`, and `primitives` imports no other
`@chatic` module at all.** That is what keeps `desktop-web` free of mobile-web
components, and the grep is the check:

```bash
grep -rn "@chatic/" libs/design-system/primitives/src | grep -v "@chatic/design-system-primitives"
```

The rule's real consequence is that **a primitive here has five independent renderers, so it cannot
be restyled to suit one of them.** A phone-shaped dialog and an admin table live in the same
`dialog.tsx`. Anything visual that only one app wants goes in that app's `className`, or in
the mobile design system — not into this file. The exceptions that did land here are listed under
[Regenerating a component](#regenerating-a-component), and they are all overlays, because an element
portalled to `document.body` is the one thing a call site cannot correct.

`toaster.tsx` is the one file here shaped for a single app — it is `apps/web`'s bottom snackbar,
and it reads that app's insets and keyframes. It stays because it is the same kind of overlay: the
toasts are portalled into one viewport mounted above the router, so no screen can restyle them,
and desktop-web, the other app that raises toasts, no longer renders it.

## Design principles

1. **Regenerable by default.** A file under `components/ui/` is the generator's output and stays
   that way unless there is a reason it cannot. 12 of the 22 modules have not been touched since
   `shadcn add` wrote them.
2. **A local edit carries its reason in this README.** The three overlay files that read `--app-width`
   re-declare the host's width cap because a `fixed` element portalled to `document.body` escapes the
   column the app shell centres its screens in. An unexplained edit is indistinguishable from upstream
   drift the next time somebody regenerates, and source files take no new comments, so the reasons
   live here, in the table below and in "Why a few overlay classes are written the way they are".
3. **Behaviour here, appearance in the host.** Components take Radix behaviour and semantic
   Tailwind classes. They never hard-code a hex, and they never read app state.
4. **The entry re-exports what an entry-only app uses, and `sideEffects: false` keeps it cheap.**
   A primitive joins `src/index.ts` when `apps/desktop-web` (or another app that has moved to the
   entry) renders it. Rollup drops what an importer does not use only because `package.json`
   declares the package free of side effects; deleting that line costs the apps that take `cn` alone
   every primitive in their bundle.
5. **One `cn`, and it is not just `clsx`.** `src/utils/index.ts` extends `tailwind-merge` with the
   repo's own `font-size` scale. Without that registration `twMerge` reads `text-callout` as a text
   _colour_ and drops it whenever a span also carries `text-foreground`, collapsing the type scale to
   the 16px browser default. desktop-web's named `z-*` scale is registered the same way, or
   `z-toast` would not override the toast viewport's `z-[100]`. The hosts' named animations
   (`animate-snackbar-in`, `animate-toast-in`, the `fade-*` and `slide-*` set) are registered for the
   same reason: a toaster swaps the toast primitive's own animations for its own, and unregistered
   both would survive the merge and the config's declaration order would pick the winner. Import
   `cn` from `@chatic/design-system-primitives`; never call `twMerge` directly.
6. **English only.** A Korean literal in a primitive is a bug — this lib is rendered by an admin
   console that does not load the app's i18n catalogue.

## Scope

**In** — shadcn/ui primitives (Radix and lucide wrappers), the toast store they share, `cn`,
and the dialog focus helpers (`utils/openerFocus.tsx`).

**Out** — the DoU mobile design system, its token sheet and its icons (the mobile design system (`libs/design-system/*/mobile`)); the
Tailwind config and CSS custom properties that give these classes values (each host app); screens,
routing, data and translation (the apps); the block renderer (`libs/design-system/chat/core`).

## Structure

```mermaid
flowchart TD
    classDef ui fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef util fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    W["apps/web<br/><i>89 files</i>"]:::ext
    D["apps/desktop-web<br/><i>154 files, through the entry</i>"]:::ext
    K["libs/design-system/*/mobile<br/><i>5 files</i>"]:::ext

    C["components/ui × 21<br/><i>@chatic/design-system-primitives/components/ui/&lt;name&gt;</i>"]:::ui
    T["use-toast.ts<br/><i>module-level toast store</i>"]:::ui
    U["utils/index.ts<br/><i>cn — imported relatively inside the lib</i>"]:::util
    F["utils/openerFocus.tsx<br/><i>dialog focus on open and close</i>"]:::util

    R["@radix-ui/* × 13<br/>lucide-react"]:::ext
    TW["tailwind.config.js + styles.css<br/><i>owned by each host</i>"]:::ext

    W --> C
    D --> C
    K --> C
    C --> T
    C --> U
    C --> F
    C --> R
    C -.->|"semantic classes"| TW
```

The arrow that is missing is the point: **nothing in this lib imports another `@chatic` module.**
Files inside the lib import `cn` and each other relatively (`../../utils`, `./button`), never through the
lib's own entry, so module boundary lint runs on this lib like on any other.

The web and mobile design system counts are files reaching a `components/ui/` path; desktop-web's
are files importing a primitive through the entry.

### Directories

```text
libs/design-system/primitives/src/
├── index.ts            the entry — `cn` and the 17 primitives desktop-web renders
├── utils/index.ts      `cn`: clsx + a tailwind-merge extended with the repo's font-size, z-index and animation names
├── utils/openerFocus.tsx  focus back to whatever opened a dialog (dialog, alert-dialog)
└── components/ui/      21 primitives, one file each, plus use-toast.ts
```

Three files hold something the name does not give away:

- `use-toast.ts` is not a component. It is the toast store — a reducer, a module-level listener list
  and a toast limit of 1 that an app can raise with `setToastLimit` — and it is the single most
  imported module here, at 187 files.
- `toaster.tsx` is the mount point `apps/web` renders once in `AppRuntime`; desktop-web builds its own
  `AppToaster` from `toast.tsx` and takes only `TOAST_DURATION_MS` from here. It is
  fully rewritten against `toast.tsx` and shares only its name with the generator's version. It also
  sets the dismiss duration for every app at once (3s): long enough to read a sentence and press an
  Undo, which the earlier 1.5s was not, short enough not to linger over the screen. A toast is `default` (success check), `destructive`, or
  `info` (a notice that is neither, which must not wear the check). `viewportClassName` adds classes
  to the bottom-anchored viewport (no app passes it today).

    It is the mobile web app's snackbar: anchored to the bottom, it slides up into place, slides back
    down when its timer runs out, and can be swiped down to dismiss early. It rests above the
    taller of `--safe-bottom` and `--keyboard-height`: `SNACKBAR_BAR_GAP_PX` (8px) over `--toast-lift` — the height
    of the tallest bar a screen keeps pinned to the bottom — or `SNACKBAR_EDGE_GAP_PX` (16px) when no bar asks. The toaster sits above the router and cannot see what is
    showing, so each bar asks for its own lift with `useToastLift(px)` while it is mounted; a bar whose
    measured height includes the bottom inset uses `useToastLiftOverInset(px, insetVars?)`, which takes the inset off (by default the larger of
    `--safe-bottom` and `--keyboard-height`; pass the variables the bar actually pads for) because
    the toaster adds it back. Which bars publish is listed in `apps/web/docs/shell/layout-shell.md`. The hook keeps them in one registry so bars can mount and unmount in any order. The sum is exported as `SNACKBAR_OFFSET` and set on the viewport as
    `--snackbar-offset`, which the host's `snackbar-in` / `snackbar-out` keyframes read so the slide
    starts and ends fully below the screen edge. The offset is capped at `SNACKBAR_CEILING` (the full height less
    `--safe-top`, 16px and `--snackbar-stack`, the height of the toasts showing; the toaster measures it and the
    visible height `--snackbar-room`), so a
    lift too tall for the screen puts the snackbar below the status bar instead of past it. The exit keyframe starts from Radix's
    `--radix-toast-swipe-end-y`, so a swiped toast keeps moving instead of snapping back first; the
    toast is `touch-none`, without which a WebView claims the vertical drag as a scroll and Radix never
    sees the swipe finish. A closing snackbar lets taps through: its
    way out crosses the composer, and a tap on Send there was lost.

- `utils/index.ts` is where the `font-size` class group is registered with `tailwind-merge`, which
  is the reason `cn` is a wrapper rather than a re-export.

`package.json` carries only the name and `"sideEffects": false`. There is no `tailwind.config.js`, no jest config and no stories. `project.json`
declares an empty `targets` map and Nx infers `build`, `lint` and `typecheck` from the tsconfigs.
`src/components/ui/.tabs.tsx.swp` is a committed vim swap file, not a source file.

### The catalogue

All 22 modules: the files outside this lib that import each one by deep path (desktop-web's `vi.mock`
strings left out), and the desktop-web files that take it from the entry. Replace the name to
re-measure a deep-path row:

```bash
grep -rln "@chatic/design-system-primitives/components/ui/button'" --include='*.ts' --include='*.tsx' apps libs \
    | grep -v node_modules | grep -v '^libs/design-system/primitives/'
```

| Module          | Deep-path importers | Where                         | desktop-web, through the entry | Local edits                                                                   |
| --------------- | ------------------: | ----------------------------- | -----------------------------: | ----------------------------------------------------------------------------- |
| `use-toast`     |                 146 | web 146                       |                             41 | `TOAST_REMOVE_DELAY` cut to 1s                                                |
| `button`        |                  19 | admin 9 · web 6 · shared 4    |                             51 | `link` in ink, underlined · 2px focus ring with gap                           |
| `dialog`        |                  17 | web 16 · admin 1              |                             30 | variants · required `closeLabel` · width cap · focus return · `overlay` scrim |
| `tooltip`       |                   1 | web 1                         |                             43 | —                                                                             |
| `input`         |                   6 | admin 4 · web 2               |                             19 | restyled to DoU tokens                                                        |
| `avatar`        |                   0 | —                             |                             21 | —                                                                             |
| `dropdown-menu` |                   9 | web 6 · ds-mobile 3           |                             12 | —                                                                             |
| `alert-dialog`  |                  11 | web 6 · admin 3 · ds-mobile 2 |                              6 | width cap · focus on open and return · `overlay` scrim                        |
| `toaster`       |                  11 | ds-mobile 7 · web 4           |                              4 | rewritten · required region `label`                                           |
| `toast`         |                   7 | web 7                         |                              7 | restyled · viewport moved to top                                              |
| `label`         |                   4 | admin 4                       |                              9 | —                                                                             |
| `badge`         |                   7 | admin 7                       |                              1 | —                                                                             |
| `sheet`         |                   7 | web 6 · ds-mobile 1           |                              — | required `closeLabel` · width cap on bottom · `overlay` scrim                 |
| `switch`        |                   3 | admin 3                       |                              2 | 3:1 track, ink edge and thumb when on                                         |
| `popover`       |                   0 | —                             |                              4 | —                                                                             |
| `textarea`      |                   2 | admin 2                       |                              2 | —                                                                             |
| `table`         |                   3 | admin 3                       |                              — | —                                                                             |
| `checkbox`      |                   2 | admin 2                       |                              — | —                                                                             |
| `context-menu`  |                   0 | —                             |                              2 | icon sizing on items                                                          |
| `tabs`          |                   0 | —                             |                              2 | —                                                                             |
| `card`          |                   1 | web 1                         |                              — | —                                                                             |
| `skeleton`      |                   1 | admin 1                       |                              — | —                                                                             |

**Every primitive has an importer.** Do not add a
primitive ahead of the screen that needs it: until then it is a dependency every install pulls and a
file no rendering can check, and when that screen comes it is a single `shadcn add`
([Adding a primitive](#1-adding-a-primitive)).

Three modules have callers inside this lib as well, so their blast radius is one hop wider than the
table row: `alert-dialog` takes `buttonVariants` from `button` and its height cap from `dialog`,
`sheet` takes the close-button contract from `dialog`, and `toaster` and `use-toast` both sit on
`toast`.

The toast is the lopsided one. 79 files call `useToast()`; exactly two mount the `<Toaster />` that
renders what they queue.

## Why a few overlay classes are written the way they are

- **`slide-up` durations are `data-[state=…]:duration-*` variants, not a plain `duration-*`.**
  `animate-in` and `animate-out` each declare their own `animation-duration` and are variant-scoped, so
  Tailwind emits them after every unprefixed utility: a plain `duration-500` loses the cascade and the
  panel runs at the plugin's 150ms default, which is over before the eye resolves a full-viewport
  translate, so only the fade registers. `sheet.tsx` was always written the variant way.
- **`slide-up` holds opacity at 1 in both directions** (`fade-in-100`, `fade-out-100`). The base class
  fades every variant, right for a card appearing in place and wrong for a panel that announces itself
  by moving: a sheet that dissolves while it slides looks like two effects competing.
- **The centred dialog's height cap exists because a centred card is placed by its middle.** One taller
  than the window loses its title off the top and its buttons off the bottom with nothing to scroll; a
  desktop window can be 480px tall. The cap keeps 1rem clear at each edge and scrolls the panel, and
  uses `dvh` so a mobile browser's collapsing toolbar is not counted as room. A dialog that wants one
  region to give way first lays itself out as a flex column and lets that region shrink.
- **`useToastLift` keeps a registry instead of each bar writing `--toast-lift`.** Bars come and go out
  of order (a dialog's CTA opens over the tab bar, the tab bar steps aside for the keyboard while the CTA
  stays), and a bar that put back the value it found would restore a lift for a bar that is gone. The
  tallest active lift wins, since that is the bar the toast has to clear. It is a layout effect so a
  toast raised in the commit that shows the bar is already lifted.
- **The toast's reduced-motion rule is stated per state.** A bare `motion-reduce:animate-none` is one
  attribute selector short of the `data-[state=…]` animation rules and never wins.

## Regenerating a component

The procedure is one command, run from the repo root:

```shell
npx shadcn@latest add <component>
```

`components.json` points the generator's `ui` alias at `@chatic/design-system-primitives/components/ui`, so the file
lands here and imports `cn` through the repo's own alias. The style is `new-york`, base colour
`stone`, icon library `lucide`.

**Ten of the 22 modules carry edits made after the generator wrote them, and re-running the command
on one of those overwrites the edit.** The list is not a claim to be trusted — it is a query:

```bash
for f in libs/design-system/primitives/src/components/ui/*.tsx libs/design-system/primitives/src/components/ui/*.ts; do
    first=$(git log --format=%H -- "$f" | tail -1)
    git diff --quiet "$first" HEAD -- "$f" || echo "$f"
done
```

| File               | What a regenerate would destroy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dialog.tsx`       | `dialogVariants` (`default` · `fullscreen` · `bare` · `slide-up`), `hideClose`, `overlayClassName`, the `--app-width` cap, `default`'s own `--dialog-width` and its viewport height cap (`VIEWPORT_HEIGHT_CAP`: `max-h-[calc(100dvh-2rem-var(--keyboard-height,0px))]`, scrolling the panel; a full-height caller passes `max-h-none`), `default`'s centre above the soft keyboard (`CENTRE_ABOVE_KEYBOARD`: `top` is the middle of what the keyboard leaves; a host with no `--keyboard-height` keeps `50%`; a caller that uses the variant as a full-height screen passes `top-[50%]` too, since a screen handles the keyboard itself and must not be lifted), the safe-area padding, the return of focus to the opener (`utils/openerFocus.tsx`), and `grid-cols-[minmax(0,1fr)]` — without that column the grid's implicit `auto` track takes a `truncate` line's unwrapped width, and the content spills past the panel, the `CloseButtonProps` contract (a rendered close button requires the caller's `closeLabel`; the generator hard-codes `Close`), and `bg-overlay/80` where the generator writes `bg-black/80` |
| `toast.tsx`        | The whole surface: `bg-toast` tokens, left accent border, viewport pinned to the top under `pt-safe-top`, custom enter/exit animations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `sheet.tsx`        | `hideClose`, and `mx-auto max-w-[var(--app-width,100%)]` on the `bottom` side, the same `CloseButtonProps` contract and `bg-overlay/80` scrim as `dialog.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `toaster.tsx`      | Status icons, `TOAST_DURATION_MS`, the bottom-anchored snackbar (`swipeDirection="down"`, `SNACKBAR_OFFSET`, the `snackbar-*` animations, `touch-none`), the two-column body layout, and the required `label` naming the toast region                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `alert-dialog.tsx` | The same `--dialog-width` rule, viewport height cap and centre above the keyboard as `DialogContent`'s `default` variant, the return of focus to the opener, focus on the first control when there is no Cancel, and the same `grid-cols-[minmax(0,1fr)]`, and the `bg-overlay/80` scrim                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `input.tsx`        | The entire class list — `bg-surface`, `border-input-border`, `text-placeholder`, `focus-visible:border-focus-border`, and a flat `text-[16px]` where the generator writes `text-base md:text-sm`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `use-toast.ts`     | `TOAST_REMOVE_DELAY = 1000`; upstream ships `1000000`, which keeps dismissed toasts in the store for 16 minutes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `button.tsx`       | The `link` variant's `text-primary-ink underline`; the generator writes `text-primary`, the fill colour, which as text on a light ground can fall under 1.5:1; and the focus ring, `ring-2` behind a 2px `ring-offset-background` gap where the generator writes a 1px `ring-1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `switch.tsx`       | `bg-control-border` for the off track, and the `primary-ink` edge and `primary-foreground` thumb on the checked state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `context-menu.tsx` | `gap-2` and `[&>svg]:size-4` on items, so icons match `dropdown-menu`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

An untouched file is not the same thing as a file identical to today's registry — upstream moves.
`tabs.tsx` here is `h-10 rounded-md` where the registry now writes `h-9 rounded-lg`, and
`skeleton.tsx` is `bg-muted` where it now writes `bg-primary/10`. Treat the output of
`shadcn add` as a diff to read, never as a no-op.

## Usage

```tsx
import { Button } from '@chatic/design-system-primitives/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@chatic/design-system-primitives/components/ui/dialog';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { cn } from '@chatic/design-system-primitives';

const { toast } = useToast();

<Dialog open={open} onOpenChange={setOpen}>
    <DialogContent variant="slide-up" hideClose className={cn('p-0', dense && 'gap-0')}>
        <DialogTitle className="sr-only">{t('invite.title')}</DialogTitle>
        <Button onClick={() => toast({ title: t('invite.sent') })}>{t('common.send')}</Button>
    </DialogContent>
</Dialog>;
```

`variant` and `hideClose` on `DialogContent`, and `hideClose` on `SheetContent`, are local additions
— they do not exist upstream and will not be found in the shadcn docs.

### Wiring

Nothing is assembled here. A host supplies three things, in this order:

```text
1. tailwind.config.js   content globs that reach libs/design-system/primitives, and the `colors` map
                        (createGlobPatternsForDependencies does the globs)
2. src/styles.css       the CSS custom properties those colours read, plus --app-width
3. <Toaster />          mounted once, near the app root — only if the app raises toasts
```

### Tokens the host must declare

Five primitive families resolve tokens that are not part of shadcn's default palette, so a host that renders
them and has not declared the tokens gets a transparent, unstyled element and no error:

| Primitive                      | Requires                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `Input`                        | `surface`, `input-border`, `placeholder`, `focus-border`                                                                             |
| `Toast`/`Toaster`              | `toast` (with `foreground` and `muted`), `main-accent`, `primary`, and the `snackbar-in` / `snackbar-out` keyframes (`Toaster` only) |
| `Switch`                       | `control-border`, `primary-ink`                                                                                                      |
| `Dialog`/`AlertDialog`/`Sheet` | `overlay` (the scrim, drawn at 80%)                                                                                                  |
| `Button` (`link` only)         | `primary-ink`                                                                                                                        |

`Switch` is held to WCAG 1.4.11's 3:1 for a control's state: its off track is the host's
`control-border` (the edge it gives interactive controls), and its on state keeps the `primary`
fill but adds a `primary-ink` edge and a `primary-foreground` thumb. The `link` variant is text, so
it takes `primary-ink` — the accent as text — rather than the fill. The host picks values that
clear those floors on its own ground; `apps/desktop-web` asserts its pairs in
`src/tokenContrast.spec.ts`.

`apps/web`, `apps/desktop-web` and `apps/block-kit-builder` declare the `Input` and toast tokens;
`apps/desktop-web` also declares `control-border`, and `apps/web` has `primary-ink` but no
`control-border` — consistent while it renders no `Switch`. `overlay` is declared by every host that
renders a kit overlay: `apps/web` and `apps/desktop-web` have it, and the removed web-ui-kit Storybook's `tokens.css`
imports `apps/web`'s values from `libs/design-system/tokens/mobile`.

```bash
grep -rn "surface:\|input-border\|main-accent\|toast:\|control-border\|ink:\|overlay:" apps/*/tailwind.config.js libs/design-system/tokens/src/tailwind.cjs libs/design-system/tokens/*/src/tailwind.cjs
```

`--app-width` is the other host-owned value, and it is a CSS variable rather than a Tailwind token on
purpose: `dialog.tsx`, `alert-dialog.tsx` and `sheet.tsx` are `fixed` and portalled to
`document.body`, so they escape the column the app shell centres its screens in and have to
re-declare the cap themselves — and they cannot read a token that only one app's config defines.
Every use falls back, `var(--app-width,100%)`, so a host that declares nothing keeps the original
full-bleed behaviour. The value is that host's own upper bound, not a phone width: a host may set
it wide enough that a surface following it fills a large device.

That is why the notice dialog — `dialog` and `alert-dialog`'s `default` variant — does not follow
it. A confirm card stretched to a phone-class column stops being a card, so the variant declares
`--dialog-width: min(311px, calc(100% - 48px), var(--app-width))` and sizes itself from that. The
third term is what keeps this library honest: it reads `--app-width` with **no fallback**, so in a
host that declares none the declaration is invalid, `--dialog-width` never resolves, and
`max-width` falls back to the original `32rem`. A host opts in by declaring an app width; it cannot
be opted in by accident.

The rule survives only while call sites carry no width class of their own — `cn` tailwind-merges in
the caller's favour, so one leftover `max-w-[…]` opts that dialog out and nothing fails loudly.

## Scenarios

### 1. Adding a primitive

Run `npx shadcn@latest add <name>` from the repo root, then read the file it wrote: the generator
targets the current registry, so a new file may not match the conventions of its neighbours. Nothing
else needs touching — no test to add — until an entry-only app renders it: then add a line to
`src/index.ts`.

### 2. A component looks wrong in one app

Fix it at the call site with `className`, or move the component to the mobile design system (`libs/design-system/*/mobile`) if it is
DoU-shaped. Editing the primitive changes it for `apps/web`, `apps/desktop-web`
and the mobile design system (`libs/design-system/*/mobile`) at once, and the two you did not test have no test suite here
to catch it.

### 3. A styled wrapper fights the layout

`cn` tailwind-merges, but Radix's `Slot` concatenates. A wrapper that injects classes through
`asChild` — `AlertDialogCancel` injects `buttonVariants()` and `mt-2` — cannot be overridden from
the outside. Drop to `@radix-ui/react-<name>` for that one node in the _consumer_, and leave a
comment saying why; the mobile design system's `AlertDialog.tsx` is the worked example. Do not fix it by
editing the primitive.

### 4. Raising a toast

Call `useToast()` from anywhere; the store is module-level, so no provider is needed. One toast
shows at a time unless the app calls `setToastLimit` — a new one then drops the oldest. `duration`
comes from `toaster.tsx` (`TOAST_DURATION_MS`, 3s; an error or a snackbar with an action 4s; 0 closes at once) unless the call passes one. The mobile
`Toaster` counts it itself and hands Radix `Infinity`, because Radix pauses its own timer on touch and window
blur and the WebView does not always send the events that resume it.
Desktop's own `AppToaster` keeps a `destructive` toast until it is closed and raises the limit to 3;
the kit leaves both to the app, because the mobile web app shares this store. An app that never
mounts `<Toaster />` swallows every toast silently.

### 5. Deciding between the two kits

If the component's name contains a DoU concept — a cloud, a place, a plan tier — it is not a
primitive. If a second app would want it under the same name, it is. When the answer is genuinely
"both", build the primitive here and the DoU-shaped composition in the mobile design system (`libs/design-system/*/mobile`); that is what
`Sheet` and `BottomSheet` are.

## How to verify

```bash
npx tsc -b libs/design-system/primitives/tsconfig.json --force
npx nx lint @chatic/design-system-primitives
```

**The type check is the whole check here.** There is no jest config and no spec file in this module, so
Nx infers no `test` target — `nx show project @chatic/design-system-primitives` lists `build`, `build-deps`, `lint`,
`typecheck` and `watch-deps`, and nothing else. Correctness of a visual change is established by
rendering it in a consumer, not here. The two behaviours this lib adds on top of Radix are tested
that way too, in `apps/desktop-web/src/app/shared/components/dialogFocus.spec.tsx`: focus returns
to whatever opened a dialog (Radix only knows the Trigger, and a dialog opened from state has none),
and an alert dialog with no Cancel focuses its first control on open. A caller that wants focus
elsewhere on close moves it in `onCloseAutoFocus` and calls `preventDefault()`.

- Type checking must be `tsc -b`. Inside the lib, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing. `tsconfig.json` references `tsconfig.lib.json` only; there is no
  `tsconfig.spec.json` because there are no specs.
- A stale `dist`/`out-tsc` produces phantom errors after a file moves. `rm -rf` and look again.
- Downstream, a changed identifier reaches `apps/web`, `apps/desktop-web`
  and the mobile design system (`libs/design-system/*/mobile`). `.github/workflows/verify.yml` type checks `desktop-web` (154 files, the
  second-largest consumer) along with the others.

```bash
npx nx typecheck web
npx nx typecheck desktop-web
npx nx typecheck admin
```

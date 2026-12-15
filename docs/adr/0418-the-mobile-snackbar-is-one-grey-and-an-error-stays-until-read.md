# ADR-0418: The mobile snackbar is one grey, and an error stays until it can be read

> Status: Accepted · Decided: 2026-12-11 · Amends: decision 3 of
> [ADR-0160](./0160-the-mobile-snackbar-sits-at-the-bottom-and-screens-lift-it-over-their-bars.md)
> · Amended by: [ADR-0422](./0422-the-mobile-snackbar-closes-on-its-own-timer-just-above-the-bottom-bar.md) — the
> timer no longer pauses, and an error stays 4 seconds
> · Scope: `libs/design-system/primitives/src/components/ui/toaster.tsx` ·
> `libs/design-system/primitives/src/components/ui/toast.tsx` · `libs/design-system/tokens/mobile/src/{light,dark}.css` ·
> `libs/design-system/tokens/src/tailwind.cjs` · `apps/web/src/app/runtime/AppRuntime.tsx`

## Context

The mobile web snackbar wore navy `#081837` in light theme and BK_800 `#3A3C40` in dark, so the same
bar changed colour with the theme. Every tone used the same bare 22px icon, and about half of the
roughly 200 `toast()` calls are errors: an error vanished after the same 3 seconds as "link copied",
with no way to close it early and a description of any length. An action such as
"View" looked like more title text. The primitive's close button carried a hard-coded `text-[red]`.

## Decision

1. **One surface colour: `--toast` is BK_800 `#3A3C40` in both themes.** On it the title
   (`#F4F5F5`) is 10.1:1, the muted description (`#CFD0D3`) 7.2:1 and the lime check 7.7:1.
2. **The tone sits in a 26px tinted badge.** Done is a lime check, an error a warning triangle in the
   new `--toast-danger` `#FF7A7A` (4.4:1 on the grey; the app's `--destructive` is under 3:1 there),
   info a grey `i`. The variant names do not change, so no call site moves.
3. **An error stays 6 seconds and shows a close button.** A caller that passes `duration` still wins.
   The button's label is required from the host, like the region's.
4. **The description clips at two lines and an action renders as a lime chip.** The chip is styled
   from the toaster's action slot, so the shared `ToastAction` primitive and desktop stay as they are.
5. The primitive `ToastClose` defaults to `text-toast-muted` instead of `text-[red]`.

## Consequences

- The light-theme snackbar is lighter than the navy it replaces, so it stands out a little less on a
  white page; it is still 10:1 against `#F4F5F5`.
- A two-line clip can hide the end of a long error. The message itself should be shorter; the clip
  stops one long string from covering half a phone screen.
- There is no countdown bar. Radix pauses a toast's timer while the window is blurred or the viewport
  is touched, and a CSS bar would keep running and lie about the time left.
- Desktop's `AppToaster`, Sonner's push banner and the block-kit builder are untouched.

## Alternatives

- **Keep the navy on light theme.** Rejected: one bar, two colours, and the navy is the one that has
  to be retuned whenever a tone colour is added.
- **Charcoal `#222325` on light theme.** Rejected: it nearly disappears on the dark theme's `#121212`,
  so the two themes would still need two values.
- **A red background for errors.** Rejected: it needs a second surface token and puts a second
  saturated colour next to the lime the design keeps as its only one.

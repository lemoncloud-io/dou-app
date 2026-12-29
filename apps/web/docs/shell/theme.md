# theme — state, DOM application, and the native sync

Covers `apps/web/src/app/hooks/useTheme.ts`, `runtime/ThemeApplier.tsx` and
`config/themeSharedKeySync.ts`. The value model, default, storage format and web↔native
contract are owned by [`apps/mobile/docs/system/theme.md`](../../../mobile/docs/system/theme.md) — this document
covers only the web-internal wiring. The storage/lane mechanism itself is
[`@chatic/config`](../../../../libs/foundation/config/README.md)'s canon; see also [stores.md](../state/stores.md)
for how apps/web wires into that mechanism generally.

Colour values are not here: `ui/theme/buildTheme.ts` turns a theme's knobs into every mobile colour token and merges
custom theme layers (ADR-0421); the defaults it produces are the CSS in `libs/design-system/tokens/mobile/src/`.

## Skins

A skin is a file of base colours, with a corner if it wants one, that repaints every screen
([ADR-0474](../../../../docs/adr/0474-a-skin-is-knob-colours-the-shell-hands-over.md)):

```json
{
    "format": "dou-skin",
    "version": 1,
    "name": "blackbean",
    "label": "Black bean",
    "radius": 16,
    "light": { "background": "268 30% 98%", "brand": "268 36% 30%" },
    "dark": { "background": "265 18% 9%", "brand": "268 34% 40%" }
}
```

`light` and `dark` hold any of the eighteen knobs of `buildTheme.ts` as `H S% L%`; one colour in one mode is enough,
and a missing knob keeps the app's default. `radius` is the corner of both modes, a whole number of pixels from 0 to
20: it becomes `--radius`, and every corner step moves with it. A skin may hold a radius and no colour. The shell sets `window.CHATIC_APP_SKIN` and dispatches `dou:skin` on the
window; `hooks/useShellSkin.ts` reads it, `ui/theme/skin.ts` checks it and computes the tokens of the active mode, and
`ThemeApplier` writes them as `<style id="dou-skin">` under `html:root`, above the app's own colours and below the
token edits of DoU Studio. A skin that fails the check leaves the default colours and logs a warning.

Block Kit cards keep their own link, mention and code colours, so a skin does not change those.

A skin reaches a screen only through tokens, so two tests hold the screens to them:

- `ui/theme/rawColors.test.ts` counts colours written straight into a source file. The files that may keep one are
  listed there with the reason: photos and video, other companies' sign-in buttons, a QR code's ground, colours that
  tell items apart, the switch's white thumb. The numbers must match, so a removed colour also leaves the list.
  It also reads the picture files of the design system: a picture that holds a colour never follows a skin, so it is
  drawn as an icon component with token fills instead, unless it is listed there as a character or a screenshot.
- `skin-colors.spec.ts` in `apps/web-e2e` opens the screens, swaps every token a skin writes between two values and fails on
  any drawn colour that stays the same, in light and dark.

Theme is the `ui.theme` registry key of `@chatic/config` (moved 2026-09-09, retiring the old
`usePreferenceStore`). The shared `@chatic/design-system-theme` package (its `ThemeProvider`) is no longer used
by web — it stays in use by desktop-web and block-kit-builder only.

## Value model

```ts
type Theme = 'dark' | 'light' | 'system';
```

- The default is **`'light'`** — with no stored value, the OS color scheme is not consulted. If
  `'system'` were the default, web (`matchMedia`) and the native shell (RN `useColorScheme`) would
  each resolve it independently, and a frame where only one side had resolved would show a visibly
  split screen.
- `'system'` is still a supported value, and choosing it keeps a live OS change reflected through
  a `matchMedia` `change` listener. But **no current UI lets a user choose it** — both
  toggles ([`Sidebar`](../../src/app/ui/components/Sidebar.tsx),
  [`MyPage`](../../src/app/features/mypage/pages/MyPage.tsx)) are light↔dark binary switches.

## Components

| Role                | Location                      | Responsibility                                                                                     |
| ------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| State + persistence | `@chatic/config`'s `ui.theme` | Lane resolution + `shell` persist (bridge sync + local mirror). Canon at the link above.           |
| Consumer API        | `hooks/useTheme`              | `{ theme, setTheme, isDarkTheme }` — same shape as `@chatic/design-system-theme`'s `useTheme`.     |
| DOM application     | `runtime/ThemeApplier`        | The `light`/`dark` class on `<html>`, the skin's colours and `meta[theme-color]`. Renders nothing. |

`ThemeApplier` mounts in `app.tsx` **outside** `AppRuntime`, because the theme has to be correct
before a session exists (the login screen, for instance). `useTheme` subscribes through
`runtime.settings` to `@chatic/config`'s global singleton, so no Context is needed.

`ThemeApplier` also updates `meta[theme-color]` because `index.html`'s pre-paint script only runs
once, at boot — without this, an in-app theme change would leave the mobile status bar color stale
until the next reload. It looks the meta tag up by `meta[name="theme-color"]`, not by `id`: binding
to an `id` would silently break the sync the moment that attribute is removed.

The boot cover (`#splash`, [boot-cover.md](./boot-cover.md)) needs nothing from `ThemeApplier`: it is
styled from the same `<html>` `dark` class, so the pre-paint script colours it and a theme corrected
before the first screen recolours it.

The color pair (`#1c1c1c`/`#ffffff`) is hand-maintained in several places that cannot import a
shared constant: `index.html`'s pre-paint script and its anti-flash `<style>` block,
`apps/mobile`'s `getThemeBackgroundColor` and the boot splash colours (`values-night/colors.xml`,
`BootSplashBackground` colour set). It equals the mobile dark `--background` (`0 0% 11%`). Changing the palette
means changing all of them together; `apps/desktop-web/index.html` keeps its own `#121212` pair, tied to neither token set.

## Storage flow — three channels, one write

`ui.theme` is `persist: 'shell'`, so `runtime.settings.set('ui.theme', theme, { lane: 'shell' })` already
handles the bridge round-trip (`SaveConfigValue`), one retry, and the local mirror — canon in the
[`@chatic/config` README](../../../../libs/foundation/config/README.md). That alone is not enough, though:
the native shell's own status bar, root background and `window.CHATIC_APP_THEME` pre-injection
read the native's own legacy `themeStore` (updated by the mobile `usePreferenceCacheHandler`'s
`'theme'` case), not `ConfigKvService`. So `hooks/useTheme.ts`'s `setTheme` writes **twice**:

1. `runtime.settings.set('ui.theme', theme, { lane: 'shell' })` — the storage
   `runtime.settings.get('ui.theme')` resolves from on the next boot.
2. `runtime.appShell.preferences.save('theme', theme)` — a confirmed `SavePreference` request underneath
   (only where the frame keeps a preference store, `null` in a browser; confirmed with one retry) — the
   storage native's own UI reads.

On top of that, `deviceStore.set('vite-ui-theme', theme)` makes a third write, into the app's
`localStorage` store —
`vite-ui-theme` is not private to web; it is shared by three apps (see below). Each of the three
channels can fail independently without breaking the others: only the second has no self-healing
path, which is why it alone gets confirmation + retry — if native owns the status bar and this
write is lost, the two layers stay wrong until the next full app restart.

**Reading** is just `runtime.settings.useConfigValue('ui.theme')` — local cache, native
injection and default-value ordering are decided by `@chatic/config`'s lane resolver and are not
re-explained here.

### First paint is still `index.html`'s job

`@chatic/config` initializes when `main.tsx` boots — the first paint, which happens earlier, does
not know about it yet. `index.html`'s pre-paint script is therefore unchanged: it synchronously
reads `localStorage.getItem('vite-ui-theme') || window.CHATIC_APP_THEME || 'light'`.
`window.CHATIC_APP_THEME` is the global the native shell injects via
`injectedJavaScriptBeforeContentLoaded`, sourced from the same native `themeStore` above — another
reason `setTheme` has to keep that store current.

[`PreferenceLoader`](../../src/app/runtime/PreferenceLoader.tsx)'s legacy bridge fallback remains
as a secondary path for a shell old enough to lack the boot injection
(`CHATIC_APP_CONFIG_BAG`): only when `runtime.settings.snapshot('ui.theme')?.isOverridden` is false does it
fetch the value via `FetchPreference` and write it with `{ lane: 'shell' }`.

### Parsing bridge values

Mobile used to store the theme via zustand persist, so a value read off the bridge or the boot
injection can arrive as a JSON envelope (`{"state":{"theme":"dark"},"version":0}`) instead of a
plain string (`'dark'`). `parseThemeBridgeValue` (`stores/preferenceParsers.ts`, used by
`PreferenceLoader`) normalizes both shapes and discards anything unrecognized. Mobile now writes
plain strings too, but some devices haven't gone through a write since the format changed, so the
compatible read stays.

## Migration notes

- **`vite-ui-theme` is mirrored forever, not moved.** This key is not web-only — `index.html`'s
  pre-paint scripts in three apps (web, desktop-web, block-kit-builder) and
  `@chatic/design-system-theme`'s `ThemeProvider` (desktop-web, block-kit-builder) all read and write it directly,
  so renaming and deleting it the way other config keys were migrated would break those call
  sites. `config/themeSharedKeySync.ts`'s `syncThemeFromSharedKey()` re-syncs
  `vite-ui-theme` into `ui.theme`'s namespaced storage on every boot instead, without ever deleting
  the original.
- The default flip from `'system'` to `'light'` stands (a decision from 2025, affecting only users
  with no stored value).
- A legacy-envelope `'system'` still found on the native side is folded to `'light'` by the mobile
  shell at init and re-written as a plain string. A plain-string `'system'` is honored as an
  explicit choice, which does not conflict with web also honoring a stored `'system'`.

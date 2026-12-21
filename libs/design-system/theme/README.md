# @chatic/design-system-theme

**A light/dark preference, and the `light` or `dark` class it puts on `<html>`.** Two source files —
a React context provider that stores the choice and applies it, and the hook that reads it back — plus
two barrels. 106 lines in total, plus one spec.

The interesting part is not the React. It is that the preference is **shared across apps on one
machine** through a single `localStorage` key, and that three `index.html` files resolve that key
before this bundle exists. This module is the runtime half of a contract whose other half is
hand-written in HTML.

## Purpose

Consumers see the `@chatic/design-system-theme` barrel and nothing else. Imports that reach past it into an
internal path number **zero**.

```bash
grep -rn "@chatic/design-system-theme/" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

Two apps mount it — `apps/block-kit-builder` and `apps/desktop-web`. A third, `apps/web`, deliberately
does not: it has its own `runtime/ThemeApplier.tsx` and `app/hooks/useTheme.ts`, API-compatible so
consumers only swap the import. The grep below includes `apps/web`'s files, which name this module only in
comments explaining why they replaced it.

```bash
grep -rln "@chatic/design-system-theme" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

**Why this is a library.** Not the seventy lines of React — those would be cheap to copy, and
`apps/web` did exactly that. It is the key. `vite-ui-theme` is not private to any app: the pre-paint
scripts in `apps/web`, `apps/desktop-web` and `apps/block-kit-builder` all read it
directly, `apps/web`'s `setTheme` writes it as an explicit mirror alongside its own `@chatic/config`
storage, and its `themeSharedKeySync.ts` reads it back. One shared machine keeps one preference
because every writer agrees on that string, and this lib is where the writing half of that agreement
lives.

```bash
grep -rn "vite-ui-theme" --include='*.ts' --include='*.tsx' --include='*.html' apps libs | grep -v node_modules
```

This lib **owns no colour.** The palette is CSS — the `light` / `dark` class is the only thing it
emits, and what that class means belongs to each app's stylesheet and to `@chatic/design-system-primitives`. It also
does not own **first paint** (each app's `index.html`), the `theme-color` meta tag (`apps/web`'s
`ThemeApplier`, `apps/desktop-web`'s pre-paint script), or any persistence beyond `localStorage` —
settings with lanes and shell hydration are `@chatic/config`'s.

## Design principles

1. **The provider owns the class on `<html>`, exclusively.** It removes both `light` and `dark` and
   adds exactly one, every time `theme` changes. A second writer of those classes in a consuming app
   is a race, not a feature.
2. **`theme` is the stored preference; `isDarkTheme` is the resolved answer.** `'system'` is a value
   that can be stored and displayed, and is never a class name. A consumer rendering a binary — an
   icon, a `Toaster` mode — reads `isDarkTheme`; a consumer rendering the choice itself reads `theme`.
3. **The storage key is a cross-app constant that happens to be a prop.** `storageKey` defaults to
   `'vite-ui-theme'` and every consumer takes the default. Passing something else does not give you a
   private preference — it desynchronises you from your own `index.html`, which still reads the
   default key before React runs.
   **The store it is kept in is a prop too.** `storage` takes the app's store for state that
   outlives the window (desktop-web passes its `deviceStore`); left out, it is this origin's
   `localStorage` through a `storage/*` store, tolerant of a full or blocked one. Either way the key lands
   in `localStorage`, where the pre-paint scripts read it — the prop only decides who writes it.
4. **Native sync is one-way and unconfirmed.** The provider hands each theme to the app's
   `onThemeChange`, and both apps that mount it post with `webClient.post`, not `request`, so
   nothing waits for the shell and nothing retries. A shell without a `SavePreference` handler answers
   `NOT_FOUND`, which a post never sees. Treat the native copy as a convenience for the shell, never
   as the source of truth.
5. **The DOM effect and the `onThemeChange` effect are separate, and only the post is gated.** This
   library imports no bridge: a UI library may not depend on `layer:bridge`. The app's callback checks
   whether the host profile has a bridge (`hostProfile().bridge !== null`, from `@chatic/bridge-client`)
   before it posts `SavePreference`; the class write runs everywhere. Keep it that way — the class is
   what the page looks like and it must not depend on which shell is hosting it.
6. **`useTheme` must be called under a provider, and nothing enforces it.** See
   [Scenario 6](#6-a-component-rendered-outside-the-provider). The guard in the hook cannot fire.

## Scope

**In** — the `Theme` union (`'dark' | 'light' | 'system'`), the context and its provider, reading and
writing the shared `localStorage` key, applying the resolved class to `<html>`, mirroring the choice
to whoever passes `onThemeChange`, and the `useTheme` hook with its `isDarkTheme` derivation.

**Out** — colour tokens and every rule keyed on `.dark` (each app's stylesheet, `@chatic/design-system-primitives`), the
pre-paint script (each app's `index.html`), the `theme-color` meta tag, native preference storage,
the `SavePreference` post and the bridge transport (each app's `onThemeChange`, `@chatic/bridge-*`), lane-aware settings and shell hydration
(`@chatic/config`, ADR-0079), and `apps/web`'s theme entirely.

## Structure

```mermaid
flowchart TD
    classDef prov fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef hook fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    Pre["index.html pre-paint script<br/><i>web · desktop-web · block-kit-builder</i>"]:::ext
    LS["localStorage<br/><i>key: vite-ui-theme</i>"]:::ext

    Prov["provider/ThemeProvider<br/><i>state · effects · context value</i>"]:::prov
    Ctx["ThemeProviderContext"]:::prov
    Hook["hooks/useTheme<br/><i>+ isDarkTheme</i>"]:::hook

    Root["document.documentElement<br/><i>one class: light or dark</i>"]:::ext
    Bridge["app's onThemeChange<br/><i>hostProfile · webClient.post</i>"]:::ext
    Consumer["Header · ThemeToggle · BuilderLayout · SettingsPage"]:::ext

    Pre -->|reads, before the bundle| LS
    Pre -->|sets the class for first paint| Root
    LS -->|useState initialiser| Prov
    Prov -->|setTheme writes| LS
    Prov -->|useEffect| Root
    Prov -->|useEffect| Bridge
    Prov --> Ctx
    Ctx --> Hook
    Hook --> Consumer
    Consumer -->|setTheme| Prov
```

**Nothing reads the class back.** The provider is the only writer and `<html>` is write-only from this
module's side, which is why the pre-paint script can set the class first without the two fighting:
they agree by both deriving from the same stored string, not by observing each other.

### A theme change, from click to shell

```mermaid
sequenceDiagram
    participant U as ThemeToggle / SettingsPage
    participant H as useTheme
    participant P as ThemeProvider
    participant LS as localStorage
    participant D as documentElement
    participant A as onThemeChange (app)
    participant B as webClient

    U->>H: setTheme('dark')
    H-->>P: the context's setTheme, spread through untouched
    P->>LS: setItem('vite-ui-theme', 'dark')
    P->>P: setState → re-render
    P->>D: classList.remove('light','dark') → add('dark')
    P->>A: onThemeChange('dark')
    alt hostProfile().bridge !== null
        A->>B: post SavePreference { key: 'theme', value: 'dark' }
    end
    Note over P,B: fire and forget — no response is awaited
```

`setTheme` writes storage **before** state, so a crash between the two leaves the preference stored
and the screen stale — recoverable on reload. The reverse order would lose the choice entirely.

### Directories

```text
libs/design-system/theme/src/
├── index.ts          public barrel — two lines of `export *`
├── hooks/            useTheme + index
└── provider/         ThemeProvider.tsx + index
```

Three things the filenames do not tell you.

- **`provider/ThemeProvider.tsx` holds the types too.** The exported `Theme` union, the private
  `ThemeProviderProps` and `ThemeProviderState`, the `initialState` and the exported
  `ThemeProviderContext` are all declared there. There is no `types.ts` and no `context.ts` to open.
- **`useTheme` re-exports the whole context.** It returns `{ ...context, theme, isDarkTheme }`, so
  `setTheme` arrives at consumers exactly as the provider built it; the hook adds one derived boolean
  and changes nothing else.
- **`isDarkTheme` calls `window.matchMedia` during render, not in an effect.** The hook samples it;
  the provider's subscription is what re-renders consumers when the OS changes — see
  [Scenario 3](#3-system-follows-the-os-while-the-app-is-open).

## Usage

Mount the provider once, at the root, above anything that renders a colour.

```tsx
import { ThemeProvider } from '@chatic/design-system-theme';

root.render(
    <ThemeProvider defaultTheme="light">
        <App />
    </ThemeProvider>
);
```

```ts
import { type Theme, useTheme } from '@chatic/design-system-theme';

const { theme, setTheme, isDarkTheme } = useTheme();
// `theme` for rendering the choice ('light' | 'dark' | 'system'),
// `isDarkTheme` for rendering a consequence of it.
```

### Wiring

`defaultTheme` is what applies when the shared key holds nothing, so it has to match what the app's
pre-paint script assumes about an empty key. The two consumers, and what each passes:

```text
apps/block-kit-builder  main.tsx      <ThemeProvider defaultTheme="system">
  └─ index.html: no stored value → follow prefers-color-scheme   (agrees with "system")

apps/desktop-web        app.tsx       <ThemeProvider defaultTheme="system" storage={deviceStore}>
  └─ index.html: no stored value → follow prefers-color-scheme, and sets theme-color
                                                                   (agrees with "system")
```

## Scenarios

### 1. First paint, before React exists

The pre-paint script in `index.html` reads `vite-ui-theme` and toggles the class synchronously in
`<head>`, so the page never flashes the wrong surface. The provider then mounts, initialises its state
from the same key, and writes the same class — a no-op in the normal case.

### 2. Choosing a theme in desktop-web settings

`SettingsPage` renders `THEME_OPTIONS: Theme[] = ['light', 'dark', 'system']` and calls
`setTheme(option)`. `apps/block-kit-builder`'s `ThemeToggle` deliberately offers two states instead of
three — `setTheme(isDarkTheme ? 'light' : 'dark')` — on the grounds that someone reaching for the
button has already decided. Both write the same key, so a machine that runs both tools keeps one
answer.

### 3. `'system'` follows the OS while the app is open

While `theme === 'system'` the provider subscribes to the `(prefers-color-scheme: dark)` media query
and keeps the answer in state; the class effect is keyed on the resolved `light` / `dark`, so an OS
appearance change re-applies the class and re-renders consumers, whose `isDarkTheme` moves with it.
The subscription exists only while the choice is `'system'`. Switching back to `'system'` reads the
query once on subscribe, so a change the OS made while `light` or `dark` was chosen is not missed.

### 4. Running inside the native shell

The host profile has a bridge when the page had a `ReactNativeWebView`, `ChaticMessageHandler` or WebKit
message handler at boot — the answer `isNative()` gave. The app's `onThemeChange` reads the profile
rather than a host port (`runtime.<port>`): block-kit-builder declares no host ports, and the desktop
shell's `appShell.preferences` is `null`. Pass a function with a stable identity (module-level in both
apps): it is an effect dependency, so a new one on every render would post on every render.
The second effect hands the theme to it, and it posts `SavePreference { key: 'theme', value: theme }`. That
effect has **no "the user chose this" guard**: it runs on mount as well as on change, so simply
opening the app inside a shell writes the current — possibly defaulted — theme into native storage.

In the desktop shell that mount-time post does a second job. `apps/desktop-web` sends no
`WebAppReady`, so this is the first non-log message a fresh window sends, and the desktop bridge host
releases the events it buffered before the page could hear them — an update prompt, a re-minted FCM
token — when it arrives. The desktop shell answers it without storing anything (the theme lives in
the renderer's `localStorage` there), and the post is not gated on whether the shell keeps a copy:
dropping it on desktop would leave a signed-out window holding those events until its first request.
`apps/web` takes the opposite approach for the same message, using `savePreferenceConfirmed` with a
retry, because its `ui.theme` is a `persist: 'shell'` config key whose write actually has to land.

### 5. Why `apps/web` left

Its `ThemeApplier` keeps the class effect and adds the `theme-color` meta update the pre-paint script
cannot keep current, and its `useTheme` moves the stored value into `@chatic/config`'s `ui.theme` on
the `shell` lane so a native-hydrated value is not shadowed. It still writes `vite-ui-theme`, as a
separate and explicitly labelled mirror, precisely so this module's two apps keep seeing the same
preference. Read that fork as the specification for what a fuller version of this lib would do, not
as a repudiation of it.

### 6. A component rendered outside the provider

`useTheme` opens with a check that reads as a guard:

```ts
if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
}
```

**It cannot fire.** `createContext<ThemeProviderState>(initialState)` supplies a real default, so
`useContext` returns that object rather than `undefined` when no provider is above. The component
silently gets `theme: 'system'`, a `setTheme` that returns `null`, and an `isDarkTheme` computed from
the OS — it renders, it just never responds to a click. Nothing in the repo hits this today because
both apps mount the provider at their root; if you move a component above the provider, the
symptom is a dead toggle, not an error.

## How to verify

```bash
npx tsc -b libs/design-system/theme/tsconfig.json --force   # the whole check
npx nx typecheck @chatic/design-system-theme                # what CI runs
npx nx run @chatic/design-system-theme:test               # ThemeProvider.spec.tsx, jsdom
```

`vite.config.mts` gives the lib its own vitest runner. The spec stubs `matchMedia` (jsdom has none)
with a controllable OS appearance, and asserts the class on `<html>`, what `useTheme` returns and when `onThemeChange` is called. Spec
files are excluded from `tsconfig.lib.json`, so they are not part of `tsc -b`.

- Type checking must be `tsc -b`. Inside this lib, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing.
- `tsconfig.lib.json` is the one that sets `jsx: "react-jsx"` and includes `src/**/*.tsx`. A `.tsx`
  file added outside `src/` is silently not compiled. It references only the
  storage libraries it imports; a new cross-lib import needs its own reference and `npx nx sync`.
- A stale `dist`/`out-tsc` produces phantom errors after a file moves. `rm -rf dist/out-tsc` and look
  again.
- **One consumer of this lib sits outside the CI type-check gate.**
  `.github/workflows/verify.yml` excludes `block-kit-builder` from its `typecheck` step, and it is one
  of the two apps that mount `ThemeProvider` (`desktop-web` is in the gate). A changed
  export signature here goes green in CI and breaks nothing it can see there — run it by hand.
- The behaviour this lib is most likely to break is not type checked at all: the agreement between
  `defaultTheme`, the stored key and each app's pre-paint script. Change any of the three and load the
  other two apps with an empty `localStorage`.

# @chatic/design-system-patterns-desktop

The screen blocks of the desktop chat surface — the page frame with its back button, the boot and page
skeletons, the toast stack and the error screen. They compose `@chatic/design-system-components-desktop`
and `@chatic/design-system-primitives`. They came from `apps/desktop-web/src/app/shared/components`. `apps/desktop-web` keeps a
thin wrapper for each one that needs the app's copy, router or logger (`PageShell`, `AppErrorBoundary`,
`RouteFallback` in `shared/components`, `AppToaster` in `runtime`).

| Tags                                           | Depends on                                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `layer:ui` `platform:web` `formfactor:desktop` | `@chatic/design-system-components-desktop`, `@chatic/design-system-primitives` (Radix primitives and `cn`), `lucide-react` icons. |

The classes are not self-contained, the same as in the components package: colours come from
`@chatic/design-system-tokens-desktop`, the type scale, `z-*` names, `w-rail` and the toast animations from
the consuming app's Tailwind `theme.extend`, and `focus-ring` from the app's stylesheet. `apps/desktop-web`'s
Tailwind `content` names this package's `src` so a build without the Nx graph still generates its classes.

## Layout

`page` · `skeleton` · `feedback`. `src/index.ts` re-exports the groups. The notes are in
[`docs/components`](./docs/components/README.md).

## Rules

- No copy: every label is a prop. The app passes its translations.
- No router, runtime, shell or logger: a block takes a callback (`onBack`, `onAction`) and the app decides
  what it does. Nothing imports `@chatic/runtime*`, `@chatic/host-*`, `@chatic/bridge-*` or `react-router-dom`.
- Semantic token classes only, so the desktop token set decides the colours.

## Verify

```bash
npx nx run-many -t lint,typecheck,test -p @chatic/design-system-patterns-desktop
```

There is no desktop Storybook yet; the blocks are seen in `apps/desktop-web`.

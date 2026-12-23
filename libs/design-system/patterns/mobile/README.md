# @chatic/design-system-patterns-mobile

The screen blocks of the mobile chat surface — headers, sheets and dialogs, viewers, list rows,
sections, layouts, media pickers and editors, empty states. They compose the components package. It was
`libs/web-ui-kit/src/composites`, except `chat` and `subscription`; the subscription cards now live in
[`apps/web`'s subscription feature](../../../../apps/web/docs/feature/subscription/cards.md), the only screens that draw them.

`apps/web` imports this package directly, and the error screens from its
`@chatic/design-system-patterns-mobile/error` entry. Until it was removed, `@chatic/web-ui-kit` re-exported it unchanged.

| Tags                                          | Depends on                                                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layer:ui` `platform:web` `formfactor:mobile` | `@chatic/design-system-components-mobile`, `@chatic/design-system-components`, `@chatic/design-system-primitives`, `@chatic/design-system-assets` and `@chatic/assets`. |

## Layout

`header` · `overlay` · `layout` · `navigation` · `section` · `list` · `feedback` · `media` · `motion`. `src/index.ts`
re-exports the groups, plus `useSlidePresence`, `SLIDE_MOTION` and
`SLIDE_FALLBACK_MS` from `overlay/slidePresence.ts`, which the chat package's `AttachPanel` uses.

`error/` (the error screens, `GlobalLoader`, `VersionUpdateBanner`) is the separate entry
`@chatic/design-system-patterns-mobile/error`, not part of the root. `GlobalLoader` takes `isLoading` as a
prop: a `layer:ui` package may not depend on the runtime binding, so the app reads `useGlobalLoader`.

## Rules

The design rules — stateless and slot-based, no copy, semantic tokens only, one icon source, layers
pointing down, a test and a story for every component — are written once, in
[the mobile design system guide](../../components/mobile/docs/guide/README.md#design-principles), and hold here unchanged. The
component notes are in [`docs/components`](./docs/components/README.md).

## Verify

```bash
npx nx run-many -t lint,typecheck,test -p @chatic/design-system-patterns-mobile
```

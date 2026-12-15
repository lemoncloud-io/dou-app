# @chatic/design-system-patterns-mobile

The screen blocks of the mobile chat surface — headers, sheets and dialogs, viewers, list rows,
sections, layouts, media pickers and editors, empty states. They compose the components package. It was
`libs/web-ui-kit/src/composites`, except `chat` and `subscription`; the subscription cards are now
[`@chatic/subscription-ui`](../../../subscription/ui/README.md), which this package's entry re-exports unchanged.

`apps/web` imports this package directly, and the error screens from its
`@chatic/design-system-patterns-mobile/error` entry. Until it was removed, `@chatic/web-ui-kit` re-exported it unchanged.

| Tags                                          | Depends on                                                                                                                                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `layer:ui` `platform:web` `formfactor:mobile` | `@chatic/design-system-components-mobile`, `@chatic/design-system-components`, `@chatic/design-system-primitives`, `@chatic/design-system-assets`, `@chatic/assets`, `@chatic/subscription-ui` and, for `GlobalLoader`, `@chatic/runtime-react/react-utils`. |

## Layout

`header` · `overlay` · `layout` · `navigation` · `section` · `list` · `feedback` · `media` · `motion`. `src/index.ts`
re-exports the groups and `@chatic/subscription-ui`, plus `useSlidePresence`, `SLIDE_MOTION` and
`SLIDE_FALLBACK_MS` from `overlay/slidePresence.ts`, which the chat package's `AttachPanel` uses.

`error/` (the error screens, `GlobalLoader`, `VersionUpdateBanner`) is the separate entry
`@chatic/design-system-patterns-mobile/error`, not part of the root: `GlobalLoader` reads
`@chatic/runtime-react/react-utils`, and the root entry, which `apps/web` and the chat
package import, must not pull the runtime binding into everything that draws a list row.

## Rules

The design rules — stateless and slot-based, no copy, semantic tokens only, one icon source, layers
pointing down, a test and a story for every component — are written once, in
[the mobile design system guide](../../components/mobile/docs/guide/README.md#design-principles), and hold here unchanged. The
component notes are in [`docs/components`](./docs/components/README.md).

## Verify

```bash
npx nx run-many -t lint,typecheck,test -p @chatic/design-system-patterns-mobile
```

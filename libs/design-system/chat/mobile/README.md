# @chatic/design-system-chat-mobile

What is drawn inside a mobile chat room — the attach panel and source sheet, message rows and their
content (code, link preview, files, media tiles, audio), receipts, reactions, threads, dividers and the
jump pill. It was `libs/web-ui-kit/src/composites/chat`.

`apps/web` imports this package directly; until it was removed, `@chatic/web-ui-kit` re-exported it
unchanged.

| Tags                                          | Depends on                                                                                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `layer:ui` `platform:web` `formfactor:mobile` | `@chatic/design-system-patterns-mobile` (sheets, the slide helper), `@chatic/design-system-components-mobile`, `@chatic/design-system-primitives` and `@chatic/design-system-assets` |

Block Kit rendering is the chat core layer next door, [`@chatic/design-system-chat-core`](../core/README.md).

## Layout

One flat folder: each component with its test and story; `src/index.ts` is the entry.

## Rules

The design rules — stateless and slot-based, no copy, semantic tokens only, one icon source, layers
pointing down, a test and a story for every component — are written once, in
[the mobile design system guide](../../components/mobile/docs/guide/README.md#design-principles), and hold here unchanged. The
component notes are in [`docs/components`](./docs/components/README.md).

## Verify

```bash
npx nx run-many -t lint,typecheck,test -p @chatic/design-system-chat-mobile
```

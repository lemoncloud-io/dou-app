# Component notes

What the pattern components do and which props need more than their name and type to use correctly. One topic
file per area. The rules every component follows are kept once, in
[`@chatic/design-system-components-mobile`](../../../../components/mobile/docs/components/README.md#rules-every-component-follows).

| Topic                                         | Covers                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| [media](./media.md)                           | Photo picker, photo editor, strips, audio detail, room media grid              |
| [overlay](./overlay.md)                       | Bottom sheet, dialogs, viewers, slide and drag helpers                         |
| [shell](./shell.md)                           | Headers, bottom navigation, tabs, screen layout, pull to refresh, empty states |
| [lists-and-sections](./lists-and-sections.md) | Rows, swipe actions, section headers, collapsible sections                     |
| [error-screens](./error-screens.md)           | Error boundaries, not-found page, global loader, version update banner         |
| [motion](./motion.md)                         | Motion tokens, reduced motion, presence and list-reorder hooks                 |

The subscription cards moved to [`@chatic/subscription-ui`](../../../../../subscription/ui/docs/components/README.md);
this package re-exports them.

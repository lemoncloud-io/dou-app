# ADR-0406: The mobile composer draws markdown as it is typed, with the desktop's rules

> Status: Accepted · Decided: 2026-12-08 · Implemented: `feat/mobile-composer-lists`
> · Scope: libs/design-system/chat/core `composer/` · apps/desktop-web
> `features/chat/components/editor` (`editorConfig`, `wireMarkdown`) · apps/web `features/channels`
> (`RichMessageInput`, the room, the thread, `utils/mentionInput`)
> · Builds on [ADR-0396](./0396-messages-carry-one-markdown-list-form.md) and
> [ADR-0236](./0236-message-marks-nest-as-the-composer-stacks-them.md)
> · The module docs are [apps/web channels/chat-room.md](../../apps/web/docs/feature/channels/chat-room.md)
> and [chat-core](../../libs/design-system/chat/core/README.md)

## Context

The phone's composer is a plain textarea. A list or a bold word reaches readers as markdown, but the
person typing sees `1.` and `**` until the message is sent. People asked for the line to become a list
as soon as `1. ` or `- ` is typed, and for styles to show while typing.

The desktop composer already does this with Lexical and a set of markdown rules written for the
message dialect: a list is `- `, `* ` or a one-to-three digit `N. `, nested by indent to three levels
(ADR-0396), and marks nest (ADR-0236). Lexical's own list rules are wider: `+ a` and `2026. Meeting`
would become lists, and readers would see them as text.

## Decision

### 1. One set of rules, in chat-core

The markdown rules, the base nodes, the theme and the wire import and export move from desktop-web to
`@chatic/design-system-chat-core` (`composer/`). Desktop-web imports them and adds only what is its own:
the mention node and the labelled link. The list patterns come from `@chatic/data-model`, the same ones
the reader uses, so what a composer writes and what a reader draws cannot drift apart.

### 2. The value stays a markdown string

`RichMessageInput` takes and emits the same string `MessageInput` does. Sending, drafts, editing and
the server see no change.

### 3. The rich field answers the textarea reads the room already makes

The room's mention picker, the edit bar and the scroll hooks read `value`, `selectionStart` and call
`setSelectionRange` and `focus` on the field. The rich field answers those on its root element, with
the caret counted in the markdown string (`readComposerMarkdownWithCaret`,
`$importComposerMarkdownAt`), so those hooks run unchanged.

### 4. An empty line starts plain

When the caret sits on an empty line, its carried style is dropped, so a new list item or the field
after a send does not keep the bold from the line before.

### 5. Enter keeps its rules

The page decides first, through `onEnterKey`, with the same `isSendKey` as the textarea. Where Enter
does not send, it continues a list, and Enter on an empty item leaves it. Shift+Enter in a list item
starts the next item, as on the desktop.

### 6. On for everyone, with no switch

The room and the thread draw `RichMessageInput` in place of `MessageInput`, for everyone. A Lab switch
would hide it from almost every person, and it would keep two composers in both pages.

## Alternatives

- **Lexical's default markdown rules.** Rejected: they turn `+ a` and `2026. Meeting` into lists that
  readers draw as text.
- **A copy of the rules in apps/web.** Rejected: two copies of the list rules are what ADR-0396 removed.
- **A new library for the rules.** Rejected: chat-core already holds the message classes both
  composers share, and has no dependency rule that keeps it from the data model.
- **`@chatic/runtime-react`.** Rejected: it is the runtime's facade, and its public surface is pinned by
  a test; editor rules are not runtime.
- **Mentions as Lexical nodes on the phone.** Not taken now: the picker, its picks and the edit bar
  would all be rewritten for one screen. The textarea reads cover them.
- **Formatting from the OS text-selection menu.** Deferred: the WebView library replaces the system
  menu whenever custom items are added, which would cost copy, paste and look up.
- **A Lab switch, off by default.** Rejected: it would hide the change from almost every person, and
  turning it off later would need a release anyway. Going back is a revert of the two pages.

## Consequences

**What it costs**

- **Styles come only from markdown shortcuts.** There is no toolbar and no menu item on the phone.
- **Caret reads cost an export.** Each `selectionStart` read exports the message twice; messages are
  short, and the reads come on a key or a tap.
- **No switch to fall back on.** A problem on a real device, such as Korean IME, is fixed or reverted
  in a web release.

**What it gives**

- The phone and the desktop write the same markdown for the same keys.
- The room's mention, edit, draft and keyboard rules keep working without a second implementation.

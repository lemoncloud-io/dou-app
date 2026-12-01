# ADR-0389: Messages carry one markdown list form

> Status: Accepted · Decided: 2026-12-01 · Scope: `libs/core/data/model/`, `libs/design-system/chat/core/`, `apps/desktop-web/`, `apps/web/`

## Context

People asked for bulleted and numbered lists in the desktop composer. A message is a markdown-like string in `content`, read by two renderers (the desktop `RichText` and the shared `tokenizeMessage` behind `apps/web`) and flattened for previews, search and the links tab. Neither reader had a list form, so the composer left lists out: a list it sent would have arrived as text everywhere else. Lexical, the composer's editor, writes lists as markdown lines with four spaces per level and accepts `+` markers and numbers of any length.

## Decision

1. **A list is markdown lines in `content`.** `- ` or `* ` starts a bulleted item, one to three digits and `. ` a numbered one. No field beside `content` and no server change.
2. **One reader of list lines.** `splitListRuns` in `libs/core/data/model/src/messageTokens.ts` decides what is a list for the shared tokenizer, the desktop renderer and the composer's import; the composer's markdown transformers use the same patterns. A list starts at a line with no indentation, ends at the first line without a marker, and is never read inside a fence or a quote.
3. **Nesting follows indentation, not a fixed width.** An item indented further than the one above is one level deeper; one indented less returns to the level it lines up with. At most three levels are drawn, deeper items stay at the third. The composer writes four spaces per level; two spaces typed by hand read the same.
4. **Numbers are drawn as written.** The reader does not renumber, so a list shows the numbers its sender typed.
5. **Previews keep the markers.** Plain text keeps `- ` and `1. ` with two spaces per level, so a preview still reads as a list.

## Alternatives

- **A list field beside `content`.** Needs a server change, and offsets drift on every edit; the reasons `content` already carries every other format.
- **Lexical's own list transformers and four-space levels.** The composer would make lists of `+ a` and `2026. Meeting` that the readers leave as text, and two spaces typed on a phone would not nest.
- **A literal `•` character.** Cannot carry numbers or nesting, and an edited message could not reopen as a list.
- **Renumbering on render.** A reader could show numbers the sender never wrote.

## Consequences

- Messages already sent whose lines start with `- ` or `1. ` now draw as lists.
- An app without this change shows the markers and the indentation as text.
- Lists inside quotes are not read; `> - a` stays quote text.

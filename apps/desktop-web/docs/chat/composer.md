# Composer

The message box at the bottom of a room and of the thread panel
(`src/app/features/chat/components/Composer.tsx`). It edits rich text in Lexical and sends the
markdown-lite string the message view renders; the conversion is `editor/wireMarkdown.ts`.

## Layout

Three rows, in Slack's order:

1. **Formats** — bold, italic, strikethrough, inline code and link, a rule, then bulleted list,
   numbered list, quote and code block. Each format button lights up while the caret's text or block carries that format. The row is
   the same component the message editor uses, so the two always offer the same set.
   Inline code is drawn as a bordered chip in the `code-inline` colour, in the composer and the message
   view alike (both read `MSG_CODE_INLINE_CLASS`), so it stands apart from the sentence around it.
2. **Text**, with the attachment tray under it.
3. **Actions** — attach ("+", only where files are accepted) and emoji on the left; the newline hint
   (shown once there is text) and send on the right.

The two button rows are two sizes on purpose, and one size each. Formats are 28px squares with 16px
icons: nine of them have to fit the thread panel. Actions are 32px squares with 18px icons, attach and
emoji drawn alike (`COMPOSER_ACTION_BUTTON`) and send in the same box with its own fill.

A format that is on carries an inset edge as well as the hover fill. The fill alone is what hovering
draws, and it is too faint against the box to be told from "off".

In a box too narrow for the format row, the row wraps onto a second line. The buttons do not shrink
and none is cut off.

The placeholder that stands in while the editor's chunk loads (`LazyComposer`) is the height of the
empty box, 121px, so the feed does not move when the editor arrives. Changing a row's height means
changing that number too.

Slack's row also has an underline button. It is left out on purpose: the wire format has no form for
it that the web and mobile readers understand, so a message sent with one would lose it on every other
client.

## Lists

A list is sent as markdown lines, the one form every reader draws
([ADR-0396](../../../../docs/adr/0396-messages-carry-one-markdown-list-form.md)): `- ` for a bullet and
`1. ` for a number. The composer's list rules are the ones the readers use (`BULLET_LINE_PATTERN`,
`NUMBER_LINE_PATTERN`, `LIST_MAX_DEPTH` from `@chatic/runtime-react`), so what the shortcut turns into
a list is exactly what the feed draws as one.

- **Starting one.** Typing `- `, `* ` or `1. ` at the start of a line, the two list buttons, ⌘⇧8
  (bulleted) and ⌘⇧7 (numbered) all turn the line into a list. ⌘Z right after the typed shortcut
  restores the typed text. `+ ` is not a marker.
- **Taking lines out.** The same button or shortcut takes only the caret's line, or every selected line,
  back to plain text; the lines around it stay a list, and a code block in the selection stays a code
  block. A nested line comes out with no indent, and items left nested under nothing move up, keeping
  their bullets or numbers and their depth relative to each other. The numbers below a line taken out
  start again from the list's first number. This lives in `unlistLines.ts`: Lexical's own command takes
  the whole list out.
- **Continuing and leaving.** ↵ still sends. ⇧↵ inside a list starts the next item, and ⇧↵ on an empty
  item leaves the list; outside a list ⇧↵ stays a line break. This lives in `SubmitPlugin`, which owns
  Enter.
- **What is sent.** Bullets always go out as `- `, numbers as the list counts them from its first
  number, and empty items are dropped. A list with nothing in it is no text: it lights neither send nor
  a draft, like an empty code block.
- **Nesting.** Tab inside a list item nests it under the item above, and ⇧Tab takes it back out. An item
  goes at most one level deeper than the item above it and no deeper than three levels, which is what
  the readers draw. Tab outside a list, during IME composition, or while the `@` list is open does not
  indent ([keyboard](./keyboard.md#tab-in-the-composer)). The handler sits in `FormatShortcutsPlugin`'s
  existing registration, since the source ratchet holds the file's effect count.
- **Reopening.** Drafts and edited messages are read back through `normalizeListIndent` outside code
  fences, so a list typed by hand with two spaces per level reopens nested and is sent four spaces in.
- **Pasted lists.** A pasted HTML list arrives as a list. A checklist goes out as plain bullets and
  anything nested deeper than three levels goes out at the third, since no reader draws more.

## Emoji picker

`EmojiPicker` is the popover behind the composer's emoji button and the message toolbar's reaction
button. Its emoji are the curated set in `utils/emoji.ts`, kept identical to the mobile web's.

Hovering an emoji names it in a hint, in the app's language, and the same name is the button's
`aria-label`. The names are the Unicode CLDR short names — what macOS and the phones show in their own
emoji search — from the `emoji` i18n namespace in `src/locales/emoji/{ko,en}.ts`, keyed by the emoji
with U+FE0F removed (`emojiNameKey`, so `☹️` and `☹` find the same name).

Those tables are **generated**, not written: run `yarn generate:emoji-names` after changing the
curation, and `utils/emoji.spec.ts` fails until every curated emoji has a name in both languages. The
data's licences are in the root `THIRD_PARTY_NOTICES.md`, and ADR-0291 records why the names come from
CLDR.
An emoji with no name (an old pick still in recents) keeps its glyph as its label and gets no hint.

The same names head the hint on a message's reaction chips (`ReactionBar`): the emoji's name on the
first line, then who reacted. A reaction from outside the curation shows the reactors alone.

## Mentions

Picking a member from the `@` list puts a chip in the text and records who was picked on it
(`editor/MentionNode.ts`). On send the chips still in the text are collected into the payload's
`mention` — `userIds` for members, `all` for the "Everyone" row (`$collectMention` in
`editor/wireMarkdown.ts`). The server goes by that record, never by the text, to decide who a
"mentions only" member is told about, and the readers go by it for the banner, the mentions inbox
and the self highlight (`mentionsMe` in `shared/utils/mentionMatch.ts`); a message with no record is
still read by its text.

- **Only a pick counts.** A name typed by hand, and a chip restored from a draft or from a message
  opened for editing, carry no id. A chip whose text has changed since the pick (a name of several
  words cut short by Backspace) stops counting. A full name left unpicked warns under the box:
  sending it would mention nobody.
- **"Everyone" is a group channel's first row.** A 1:1 and my notes-to-self have none, and neither
  does the box that edits a sent message: an edit does not change who was mentioned. On a bare
  `@` the row stays first but the highlight starts on the first person, so Enter names someone
  instead of calling the whole channel.
- **A resend keeps the mention.** The failed row holds the record, and both Retry and the reconnect
  sweep rebuild the payload from it (`toSendPayload`).
- **The list's order.** Members sort by name with me last: Enter picks the first row, and a list that
  put me first made mentioning myself the default. I stay in the list, one arrow key away. Typing
  filters people by any part of their name, but the "Everyone" row only answers to the start of its
  title or of the word it writes, and sits after the people, because letters from the middle of those
  words are far more often someone's name being typed. Members who share a display name get a second
  line with their other name, since two Adas are two people.
- **Korean input.** The `@` list is its own plugin, not Lexical's typeahead, which stops tracking while
  an IME composes and would break Korean mentions from the first syllable. The list follows
  composition, so it filters from the first syllable. Lexical re-dispatches Enter when a composition
  ends; that Enter picks the highlighted member and is consumed, so it is never taken for "send". Enter
  in the middle of a composition only commits it. A pick leaves a space after the chip, and the space a
  person types next out of habit (including the one that commits a composition) is dropped instead of
  doubling it.
- **Placement and roles.** The list opens above the caret and flips below it when the caret is too near
  the top; a window that fits neither keeps it above. While it is open the editor is a combobox that
  names the list, and goes back to a textbox when it closes. Picking uses mousedown so the editor
  keeps focus, and a blur that leaves both the editor and the list closes it, so a list nobody sees
  does not keep swallowing keys.

## Links

The link button opens Slack's dialog: **Text** and **Link**, then Save or Cancel. Text starts as the
selected words, or as the words of the link the caret is in, which is then edited in place. Save puts
the words back as a link to the address. With no words the address goes in bare, as if it had been
typed, and the autolink plugin marks it. The button lights up while the caret is in a link.

The address has to be `http(s)` with a host: `example.com` gets `https://`, parentheses are
percent-encoded (`Foo_(bar)` becomes `Foo_%28bar%29`, the same page to a browser), and anything else
— a space, another scheme — keeps Save off. Brackets in the text become parentheses and line breaks
become spaces, since either would end the words early.

A labelled link travels as `[words](address)`. Readers draw it only when the words hold no brackets or
line breaks and the address is http(s) with a host and no spaces or parentheses — the same rule in this
app's `RichText` and in apps/web — so `[x] done (see notes)` stays text. Previews (sidebar,
notifications, search) show the words, so search finds a labelled link by its words, not its address.
Typing `[words](address)` by hand is not a shortcut; it is sent as typed and still read as a link.

A pasted web page keeps its links only where a message can carry them. An anchor to a relative path,
`mailto:`, or an address with parentheses is unwrapped to its words (`LinkGuardPlugin`). When a message
is opened for editing, only what readers would draw as a link becomes one.

## Code blocks

Enter sends, which rules out the usual markdown trigger (Lexical opens a fence on Enter after
` ``` `). So the composer does it the way Slack does:

- **Typing.** The third backtick of a line that holds only ` ``` ` turns that line into an empty
  code block with the caret in it. Undo brings the backticks back.
- **Inside a block** Enter still sends and Shift+Enter breaks the line. ArrowDown at the end of a block
  that ends the message adds a paragraph under it — otherwise there would be no way out by keyboard.
- **Button and shortcut.** The code block button and ⌘⇧⌥C toggle the current lines in and out of a
  block.
- **Pasting** plain text that contains a fence (` ```sh … ``` `) inserts the fenced part as a
  code block and the rest as text, using the same fence rule as the message view
  (`utils/fences.ts`). A paste that carries HTML is left to Lexical's own import.
- **An empty block** counts as no text: it neither enables send nor saves a draft.

On send a block is written as a fence. When the code itself holds ` ``` `, the fence is
lengthened to four backticks, and the reader pairs fences by length so the block arrives whole.

## Sending, drafts and pasting

- The box stays editable while a send is in flight and sends are not gated on each other: the
  optimistic row gives the feedback, and a caret that stays put keeps typing continuous. After a send the
  document is cleared and focus goes back after that clear has committed; focusing before it leaves the
  caret inactive. Carried-over bold or italic is dropped so the next message starts plain.
- A draft is saved per channel (a thread has its own) as the wire string a send would deliver. An empty
  document removes the entry instead of leaving an empty key behind. The editor loads the channel's
  draft after it mounts, which is why focus work waits a tick. Drafts are stored on the device, at
  most 50, and every sign-out empties them ([storage](../storage/README.md#why-a-store-lives-where-it-does)).
- Shortcuts read `event.code`, because macOS Option remaps `key`. ⌘B and ⌘I are bound explicitly: the
  desktop shell does not fire Lexical's built-in ones reliably. The shortcuts are ⌘B bold, ⌘I italic,
  ⌘⇧X strikethrough, ⌘⇧C inline code, ⌘⇧⌥C code block, ⌘⇧8 bulleted list and ⌘⇧7 numbered list.
- **Pasted files** join the attachment tray and the text goes in untouched. A copy out of Excel or Word
  puts the cells' text and a picture of them on the clipboard together; taking the picture used to
  throw the text away, so the plain text is inserted too, but only for a rich copy (HTML or RTF on the
  clipboard). Finder and Explorer put a copied file's name on the clipboard as plain text, which is not a
  message. A paste inside the tray's preview dialog is ignored: React would bubble it here from the
  portal and add files behind the dialog.
- The placeholder is one line, cut short if it has to be: a wrapped placeholder makes an empty box
  look like it already holds two lines. The newline hint appears only once there is text, which is
  when people need it, and an unpicked `@name` warns while it matters.
- In the thread panel the box uses tighter padding and gaps. At the panel's 360 px default the room's
  spacing left the reply box about 160 px wide and its placeholder wrapped.

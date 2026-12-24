# chat

The home screen's conversation surfaces: the sidebar's channel and direct-message lists, the room
(`ChatPane`), and the composer. The code lives in `src/app/features/chat/`, with shared hooks and
stores in `src/app/shared/`.

## Documents

- [direct-messages.md](./direct-messages.md) — cloud 1:1s: where they are listed, how one is started
  and opened, and how the other person is named and pictured.
- [composer.md](./composer.md) — the composer's three rows, and how a code block is opened, left and
  pasted when Enter sends.
- [composer-links.md](./composer-links.md) — a URL typed into the composer shows as a link, and
  why the composer and the message view cannot disagree about what a link is.
- [feed-windowing.md](./feed-windowing.md): which feed rows are mounted, how the reading position
  holds while rows are measured, how a jump reaches a row outside the window, and how older history is
  paged past deleted messages.
- [feed-scrolling.md](./feed-scrolling.md): where a room opens, when the feed follows the newest message,
  and when the "New messages" divider appears and clears.
- [messages.md](./messages.md): which chats become rows, how author blocks and names are resolved, how
  message text, mentions, link chips and reactions are drawn, what a copied selection reads as, and what
  edit and delete do.
- [sidebar.md](./sidebar.md): the Home sidebar's rows, sections, ordering, dragging, keyboard walk, row menu
  and the quick switcher.
- [opening-rooms.md](./opening-rooms.md): how a notification, link, saved item or list pick selects a room,
  what is deferred until data loads, and when a pending open is given up.
- [jump-and-return.md](./jump-and-return.md): a jump to one message, and the "Back to …" that returns
  the reader to where they were reading.
- [read-counts.md](./read-counts.md): the faces marking where each member stopped reading, the list of who read a message, and
  the thread panel's "New messages" divider — where they show, how members' read positions are counted, and why every
  member's join syncs while a room is open.
- [room-names.md](./room-names.md): one name per room on every surface, and the profile cache behind it.
- [channel-settings.md](./channel-settings.md): the channel settings panel's sections, and the channel
  ID a group channel shows for pointing a service at it.
- [images.md](./images.md): adding images, the tray, tiles and their states, the viewer, and image
  previews in the sidebar and notifications.
- [onboarding.md](./onboarding.md): the first-run welcome, shown once per account, the Self Channel
  row it waits on, tips that match what the account has, and the welcome page of an empty place.
- [inbox.md](./inbox.md): the device-local inbox — the five kinds it captures (mentions, 1:1 messages,
  replies in my threads, reactions to mine), one item per message, and who reads which kind.
- [lists.md](./lists.md): the Channels and DM destinations' lists — what a row shows, who a DM row
  names, their order, and the one cache observation their previews come from.
- [saved.md](./saved.md): Save for later — what a saved item keeps, the Saved items page and its
  filters, and what closes it.
- [my-threads.md](./my-threads.md): the device's record of my threads, which the inbox's Threads tab
  reads — which threads it holds, the three ways one gets in, and what it cannot know.
- [threads.md](./threads.md): how the thread panel gets a root and replies that are older than the loaded
  window, what it shows while it cannot, and how a root in the feed marks replies the reader has not seen.
- [keyboard.md](./keyboard.md): the feed's single tab stop, hover-revealed controls, which layer owns a
  key, focus on open and close, the next-unread, Back and Forward and number shortcuts, and the line of
  hints a held modifier shows.
- [message-editing.md](./message-editing.md): the editor a message opens in, and why the wire string carries no
  escapes.
- [webhook-messages.md](./webhook-messages.md): how a message posted by an integration looks (the
  card with its type badge, accent colour and source link, and the sender's name), and how
  notifications, unread counts and previews treat it.
- [notifications.md](./notifications.md): the OS banner's title for a mention, what the title promises,
  and how a push from another cloud or the relay is shown and opened.
- [live-data.md](./live-data.md): where the channel list, the feed and the background features get their
  data, and the traps in observing a cache across cloud switches.
- [unread-badges.md](./unread-badges.md): how a channel's unread count is derived, the read receipt, the
  place and cloud totals, and what keeps them fresh.
- [send-outbox.md](./send-outbox.md): sending, retry and discard addressed to a cloud, and the automatic
  resend of failed messages.
- [push-routing.md](./push-routing.md): which cloud and place a forwarded push belongs to, when it shows,
  and the link a click opens.

Dialogs reached from the sidebar and the room header:

- [message-search.md](./message-search.md): what the search dialog looks through, what counts as a hit, and
  how "nothing loaded", "no match" and "could not read" differ.
- [create-channel.md](./create-channel.md): who is offered a new channel, the name rule shared with rename and
  how a refused create is explained.
- [channel-members.md](./channel-members.md): how the roster loads, what an invite writes locally, and kick with
  undo.
- [invite-waiting.md](./invite-waiting.md): the waiting dialog's polling, cancel and reissue.

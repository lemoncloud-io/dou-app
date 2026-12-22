# ADR-0448: The web message search reads packed per-room text shards

> Status: Accepted · Decided: 2026-12-22 · Implemented: `feat/chat-search-shards`
> · Scope: `@chatic/db-indexeddb` (`IndexedDBAdapter`, `IndexedDBDatabase`, `IndexedDbGlobalSearchSource`,
> `chatSearchShards`), the `IndexedDbConnection` port in `@chatic/data-local`, and the optional `chatLimit` on
> `GlobalCacheSearchQuery`
> · Related: [ADR-0316](./0316-a-room-media-index-is-judged-on-the-web-and-stored-beside-the-chat-rows.md)
> (the room media index, the precedent for derived records beside the chat rows)

## Context

The cross-cloud search on the web and the desktop app answered from IndexedDB by reading every cached
chat row of every cloud (`getAll` on `type_cid_uid` with only `type` bound) and matching `content` in
memory. Its cost grows with the number of records, not their size: each record is cloned out of the
store. Measured on a Mac with headless browsers and rows of about 600 bytes, a search over 100,000 rows
took 844 ms in Chromium and 1,043–1,339 ms in WebKit, which is the engine of the desktop app on macOS
and of Safari. A background backfill of older messages would push caches to that size, so the search
had to get cheaper first. The phone answers from SQLite (`LIKE`), 118 ms for the same rows on the same Mac,
and is not changed here.

A store of slim rows holding only the text was measured too and was slower (WebKit 3.7 s at 100,000):
fewer bytes, the same number of records. Packing 50 messages into one record brought the same search to
59 ms in Chromium and 117 ms in WebKit.

## Decision

**The web store keeps a search shard per room and 50-message block, and the search reads shards, not
rows.**

- A shard is a record in the existing `cache_store`: `{ key, type: 'chatsearch', cid, uid, channel_id,
packed }`, keyed `chatsearch:<cid>:<uid>:<channelId>` + NUL + the block (`⌊chatNo / 50⌋` in ten digits,
  `u` for unsent rows). `packed` is one string: per message the chat id, `createdAt`, `chatNo` and the
  lower-cased content, fields split by U+0002 and messages by U+0001 (both replaced by spaces in the text;
  a keyword holding either is answered by a scan). One string so a search rejects a shard with one
  `includes` before taking it apart; a map of entries measured the same on writes. It sits in `type_cid_uid` like every other record, so no index and no database version is added.
- **Every chat write keeps the shards in the same transaction.** `writeBatch` takes
  `mergeSearchShards` (set the entries of the rows written) and `dropSearchEntries` (read a row before it
  is replaced or deleted and drop its entry from the block it was in, unless the same batch rewrites it
  there). A row whose text, `createdAt` and block are unchanged — a read count, a reaction, a merge —
  touches no shard at all. Merges on one shard in one batch are applied in order on one copy. Clearing a
  room or a scope deletes its shards; cap eviction deletes the blocks it emptied and trims the block it cut through.
- **A shard is a candidate list, the row is the answer.** The search matches entries, then loads the
  matching rows in one transaction and applies the same `content` match to the row, so a stale entry costs
  one wasted read and never a wrong result.
- **Coverage is checked by count.** Before using the shards of a scope the search compares the number of
  chat rows (`count` on `type_cid_uid`, 68 ms at 100,000 in WebKit) with the number of entries in the
  shards. Fewer entries than rows means rows were cached without shards — before this change, or by an
  older bundle in another tab. That search scans the rows as before and fills the missing entries in the
  background: the fill passes row keys, and each row is read again inside the transaction that indexes
  it, so a row deleted since the scan is not indexed, and an entry a newer write set is kept
  (`onlyAbsent`). Entries are counted, not de-duplicated, because a row has at most one entry; an entry
  whose row is gone is dropped by the first search that meets it.
- **A query may cap the messages it wants.** `GlobalCacheSearchQuery.chatLimit` stops once that many
  matching messages the screens show (not `hidden`, not a reaction or edit event) are found, newest first
  by `createdAt`; rows the screens drop are returned along the way. Chats come newest first, as SQLite
  already returned them. The web search screen asks for 200 and shows 30. The phone's source ignores the
  cap.
- When a query names a cloud, channels and sites are read for that cloud only.

## Alternatives

- **A two-character inverted index.** It answers substring queries of two or more characters, the search
  screens' minimum, but writes about 40 index records per message: 4 million records for 100,000 messages,
  and every write and eviction touches dozens of them.
- **Slim rows with only the text.** Measured slower than the full rows in WebKit; the cost is per record.
- **Walking a cursor and stopping at the first page of matches.** A keyword with no match still walks
  every row, and cursors are slower per record than `getAll`.
- **An in-memory full-text library.** It would be rebuilt from every row at each boot and hold every
  message's text in memory for the session.
- **Checking coverage by listing row keys.** Exact, but `getAllKeys` over 100,000 rows took 1.95 s in
  WebKit, more than the search it guards.
- **A fill mark in `meta`.** It cannot see rows an older bundle wrote after the mark, which the count does.

## Consequences

- Searching cached messages got 6–20 times faster, with this library bundled into headless browsers
  (100 rooms, newest 200 matches, median of five; a rare word, a word in 700 rows, a word in nearly every
  row, and a word in none):

    | Rows    | Chromium before → after | WebKit before → after    |
    | ------- | ----------------------- | ------------------------ |
    | 10,000  | 106–110 → 8–18 ms       | 173–361 → 18–65 ms       |
    | 50,000  | 491–515 → 39–71 ms      | 1,185–1,834 → 124–233 ms |
    | 100,000 | 867–937 → 66–138 ms     | 5,246–8,389 → 301–385 ms |

    The machine was heavily loaded during that run (load average above 200; WebKit's 100,000-row baseline
    was 1.3 s when quiet), so the ratios carry more than the absolute times.

- A chat write costs more. A page of 50 rows in one room went from 1.5 to 2.1 ms in Chromium and from 9
  to 13 ms in WebKit; a page spread over 50 rooms, which touches 50 shards, from 1.9 to 6.5 ms and from
  9 to 38 ms. The cost is one shard read and write per room a batch touches, not bytes: packing the
  entries did not change it, and the extra row read for the drop costs about what the rows' own writes
  do. The text is stored twice, in the row and in the shard.
- The first search after this ships, and any search after rows were cached without shards, costs one
  full scan.
- An edit written by an older bundle in another tab is not reflected in the shards, and a newer tab that
  writes the same edit afterwards finds the row already unchanged and skips the shard too: the message is
  missed for its new words until its text changes again. Rows an older bundle adds are caught by the count
  and filled; rows it deletes leave entries that are dropped when a search meets them.
- The search screens' result order changes from storage order to newest first.

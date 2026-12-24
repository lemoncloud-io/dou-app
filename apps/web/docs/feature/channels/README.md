# channels

**The conversation itself: the room, the thread, the settings screen and the invite flow.** This
feature owns `apps/web/src/app/features/channels` — every screen you reach once a channel has been
chosen. It observes the channel, its members and its messages, writes sends, reads, reactions,
membership changes and invites, and exports one thing to the rest of the app: `ChannelRoutes`.

This document is the map. Every per-topic detail is canonical in the sibling files listed under
[Documents](#documents), and nothing is restated here.

## Purpose

`index.tsx` exports `ChannelRoutes`, and `routes/PrivateRoutes.tsx` is its only consumer. Everything
else is internal — but five other features reach into this one for pieces of it. What they take:

```bash
grep -rn "channels/" --include='*.ts' --include='*.tsx' apps/web/src/app/features apps/web/src/app/routes \
  | grep "from '" | grep -v "^apps/web/src/app/features/channels"
```

Today that is:

- `ConfirmDialog` (four callers);
- `resolveChannelTitle` / `resolveChannelAvatar` and `useDmPeers` — the home list and place channel
  management, which must name a room exactly as the room does;
- `lastChatPreview` (`utils/lastChatPreview.ts`) — the line a room row prints for its last message, on
  home, search and place channel management;
- `messageSearchText` (`utils/messagePlainText.ts`) — a search result that highlights inside it;
- `toPlainPreview` itself, which home uses for a draft line.

The title and avatar resolvers are shared **on purpose** — see
[dm-and-self-chat.md](./dm-and-self-chat.md). The rest is the ordinary pressure of a
shared component sitting in a feature folder.

This feature does **not** own:

- **the channel list** — that is `home` ([../home/README.md](../home/README.md)), including unread
  badges and previews;
- **relay 1:1 invites** — issuing and accepting belongs to `invite`
  ([../invite/README.md](../invite/README.md)); a DM's re-invite hands off to it;
- **push routing into a room or a thread** — [bridge/push-navigation.md](../../bridge/push-navigation.md);
- **caches, cursors, the join window and the feed predicates** — `@chatic/data-*`
  ([libs/core/data](../../../../../libs/core/data/README.md));
- **presentation primitives** — the mobile design system (`@chatic/design-system-*-mobile`), with Block Kit bodies drawn by
  `@chatic/design-system-chat-core`.

## Design principles

1. **A page owns data and orchestration; a component owns how it looks.** Every visible element
   comes from the mobile design system (`@chatic/design-system-*-mobile`), assembled here. A screen never invents a colour or a glyph.
2. **One page per surface, not per stereo.** `ChannelRoomPage` serves group, 1:1 and self rooms;
   the differences are variants and gates passed into components. Scrolling, keyboard handling,
   grouping, reactions, threads, read cursors and paging are identical across all three, and
   splitting the page would duplicate every one of them.
3. **One answer per question, shared by every surface that asks it.** A room's title, its avatar,
   a person's display name, who the DM peer is — each has exactly one resolver, because the bug
   they exist to prevent is the same room reading differently in the list and in the room.
4. **Reads observe the cache; freshness is a separate registration.** No screen fetches to render.
5. **Derive before you filter.** Reactions and threads are built from the unfiltered cache window;
   the feed filter runs after, on the rendering list only.
6. **Guess nothing about a person's state.** Where the server cannot distinguish two situations —
   invited versus departed is the standing example — the screen says less rather than guessing.

## Scope

**In** — the room and its message stream, the full-screen thread, reactions, the settings screen and
its dialogs, the channel invite screens, the cloud 1:1 picker, and the hooks and pure derivations
behind them.

**Out** — the home list and its badges (`home`), relay invite issue and accept (`invite`), push
navigation (`notifications`), place profiles beyond opening their editor (`place` / `home`), and
everything below the repository call (`@chatic/data-*`, `@chatic/runtime-react`).

## Structure

**A component never calls a repository.** Data enters through `hooks/`, and a component receives it
as props — which is why the pure modules in `utils/` can be tested without React or a runtime.

Seven screens sit behind `ChannelRoutes`: the room, the full-screen thread, settings, the two invite
screens (adding people, and the issued link), an audio file's detail and the room's file list
([audio-files.md](./audio-files.md), [room-files.md](./room-files.md)). Above them `ChannelRoutes` mounts
`RoomAudioHost`, the one audio player those screens share. There is no create-channel screen here — a room
is created from `home`, and a self chat is created by the server.

Files whose contents the name does not give away:

- `types/index.ts` — `ClientChannelView`, `ClientChatView` and `ChannelMember`, plus re-exports of
  the domain models, so feature code imports its types from one place. There is no `types/` file per
  model to open.
- `lib/` holds two kinds of module. Through its barrel, the answers other features are allowed to
  borrow: `resolveChannelTitle`, `resolveChannelAvatar` and `channelStereoPolicy`. Outside it, the frame maker for videos sent without a poster (`videoFrames.ts`),
  reached only through `hooks/useVideoFrames`, and the browser's own fetch, save and share of a sent file
  (`fileDownload.ts`, `browserShare.ts`, `browserMediaExport.ts`), reached through `hooks/useFileDownloads`,
  `hooks/useImageExports` and `components/DocumentPreview` ([image-send.md](./image-send.md),
  [image-export.md](./image-export.md)). The image cache itself is `@chatic/host-web-browser`'s, shared with
  the avatars and with the desktop app; `hooks/useCachedImages` reaches it for the feed. The pdf.js loader (`pdf.ts`) is reached only through
  `components/DocumentPreview`. Two more for audio: the
  waveform computation (`audioWaveform.ts`, reached through `hooks/useAudioWaveform`) and what this device
  remembers about a room's files — hidden items and computed waveforms (`localMediaPrefs.ts`, stateful: it
  reads and writes the page's device store) ([audio-files.md](./audio-files.md), [room-files.md](./room-files.md)). Everything else that is
  pure lives in `utils/`.
- `utils/membership.ts` — `hasLeftChannel`, `isChannelMember`, `isSomeoneElsesSelfChat`, three
  questions about a join row that nothing else can answer.
- `utils/displayName.ts` — the one chain that turns a user id into a name.

Every native call goes through the host's ports ([host-ports.md](../../bridge/host-ports.md)): the
viewer's and the file card's save to the photo library and file share sheet through `runtime.files.transfers`; contacts, the share sheet, external links, the clipboard
and link previews through `runtime.links`; a document's open and save and a received video's first
frame (`hooks/useFileDownloads`, `hooks/useVideoFrames`) through the app's transfer module,
`runtime.files.transfers`; the OS settings page, from the contact invite's permission banner, the
attach panel's and the voice recorder's permission prompts and a refused save or download, through
`runtime.appShell.systemSettings`. Attachments reach the shell through the page's `bridge/` modules,
which call the `media` and `files` ports, rather than from the feature itself
([image-send.md](./image-send.md)): the photo grid through `bridge/photoLibrary.ts`
(`media.photoLibrary`: the albums, a page of photos, a photo's bytes, and keeping a picked video), the
app's own picker through `bridge/attachmentPicker.ts` (`media.picker` and `media.videoConverter`; where
they are `null` the page opens its own file input instead), the uploads through `bridge/shellUpload.ts`
(`files.put` and the transfer module), the camera entry's permission check through
`bridge/cameraAccess.ts` (`media.cameraPermission`), and a voice message through
`bridge/audioRecorder.ts` (`StartAudioRecording`, `StopAudioRecording`; the attach panel's voice entry
is drawn only where the handshake lists them).
The viewer's save and share download through `bridge/shellDownload.ts`, and show only when the app's
handshake lists both messages ([image-export.md](./image-export.md)).

## Documents

| File                                                   | What it covers                                                                                                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [data-layer.md](./data-layer.md)                       | the 40 hooks: observing, sync registration, paging, read cursors, the writes                                                                                   |
| [image-send.md](./image-send.md)                       | Photos, videos, documents and audio: the attach panel and pickers, voice messages, the send, the tiles, cards and viewer, the image cache, retry and leftovers |
| [audio-files.md](./audio-files.md)                     | Audio: the bubble, the room's one player, the mini player, the detail screen and its waveform, the audio send sheet                                            |
| [room-files.md](./room-files.md)                       | The room's files and links from this device's cache: tabs, finding older files, selecting, hiding on this device                                               |
| [photo-edit.md](./photo-edit.md)                       | Editing picked photos before the send, from the grid or above the composer: the editor, its edit, reading, drawing at the send, limits                         |
| [image-export.md](./image-export.md)                   | Save and share in the viewer: when the buttons show, the bottom bar, save all, retries, waits and toasts                                                       |
| [chat-room.md](./chat-room.md)                         | the room screen: header, stream, message row, system notices, attachments, composer, scroll                                                                    |
| [chat-room-ui.md](./chat-room-ui.md)                   | layout and gesture constraints in the room's components: long-press boundaries, row sizing, the list's spacers, sheet heights, safe-area padding               |
| [room-search.md](./room-search.md)                     | search mode in the room: the header field and chips, the result bar, the list sheet, stepping, back                                                            |
| [reactions-and-threads.md](./reactions-and-threads.md) | the fold, the toggle, gestures, the emoji picker, thread derivation, the thread page                                                                           |
| [channel-settings.md](./channel-settings.md)           | the settings screen, the member list, the notification level sheet and the four dialogs                                                                        |
| [dm-and-self-chat.md](./dm-and-self-chat.md)           | per-stereo identity: title chain, avatar rule, the DM peer, peer absence and re-invite; listing and starting a cloud 1:1 (picker, profile row, `useStartDm`)   |
| [invite.md](./invite.md)                               | the two invite screens: place candidates, device contacts, the invite link                                                                                     |

## How to verify

```bash
npx jest --config apps/web/jest.config.js --runInBand --watchman=false apps/web/src/app/features/channels
npx tsc -p apps/web/tsconfig.app.json --noEmit
```

Traps that apply here:

- The app type-checks against the **built** `.d.ts` of the libraries, not their sources, so a change
  to a design-system package or `@chatic/data-*` needs that library built first or the app reports
  "property does not exist". A stale `dist`/`out-tsc` produces phantom `TS6305` errors; delete the
  `*.tsbuildinfo` files under it and build again.
- Jest does not type-check — a broken fixture surfaces at runtime as "… is not a function".
- Downstream of this feature: `home`, `place`, `search`, `invite` and `mypage` all import from it
  (see the grep under [Purpose](#purpose)), so a change to `lib/`, `utils/` or `hooks/` reaches
  their suites too. Run the whole app project when touching those.

## Helper internals

- [image-cache-internals.md](./image-cache-internals.md): how loads share a fetch, holders and eviction, what a load
  reports, and the image store's layout.
- [waveform-and-hidden-media.md](./waveform-and-hidden-media.md): the device-local hidden-media set and waveform cache,
  and how a waveform is computed.
- [browser-file-handling.md](./browser-file-handling.md): attach sources, downloads and saving in a browser, and the
  PDF loader.
- [contact-helpers.md](./contact-helpers.md): how device contact names are composed and sorted, and the number-reading
  memo.

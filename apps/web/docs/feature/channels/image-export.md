# Image export — save and share in the viewer

**Inside an app that can, the media viewer saves the showing photo or video — or every one of the
message — to the phone's library, or puts the showing one on the share sheet.** The page does not
hold the bytes, so the shell downloads the original itself and hands its own file onward; the page
only starts the download, waits, and reports the result.

**In a browser tab the page does it itself** — it fetches the original, hands it to the browser as a
download, or puts it on the browser's share sheet ([§ In a browser tab](#in-a-browser-tab)).

What the shell does with each message — where a download lands, which files it lets out, the
permission prompts — is [apps/mobile media-export.md](../../../../mobile/docs/native/media-export.md)
and [file-transfer.md](../../../../mobile/docs/native/file-transfer.md). This document is the page's
side.

## Why the shell downloads

WKWebView ignores `<a download>`. And the page cannot hand the shell the bytes it shows, because it
may not have them: a tile draws the signed address straight into `<img>` when storage sends no CORS
headers ([image-send.md](./image-send.md#the-image-cache)), and the production bucket is not known to
send them. The shell fetches the address as a plain HTTP client, where CORS does not apply. So the
export never reads the page's image cache, even when it holds the photo.

## When the buttons are there

`bridge/shellCapabilities.ts` holds what the app's handshake said, and `useCanExportImages()` is true
only when `supportedWebMessages` lists **both** `SaveToPhotoLibrary` and `ShareFile`. `main.tsx`
gives it the handshake reply the moment it arrives; before that, and in a browser where there is no
reply, the answer is false.

Every phone app this page runs in lists both, and takes videos as well as photos, so the handshake is
what tells the app from a browser rather than one app version from another. Without it, a page whose
host `files` port has no app transfer module (`runtime.files.transfers` is `null`) takes the browser
path below; one that is neither shows no buttons. It arrives asynchronously, which races nothing here:
the buttons start hidden, and the viewer opens long after boot.

**Where they sit.** Share at the left end and save at the right end of a bar along the viewer's
bottom edge (`renderFooter`); the top bar keeps only the position and the close button. The
snackbar rests at the bottom too, and a toast is pressable, so while the bar shows the viewer
asks for a lift of its height with `useToastLift` (76px: 24px lead-in, a 36px button, 16px under
it) and the toast a press raises lands above the buttons instead of on them. The viewer also
ignores presses on anything drawn over it from outside its own dialog — a toast — or pressing a
toast's **Settings** would close the viewer on the way and never reach the button. A tap on the
viewer's own backdrop still closes it.
Keys and drags on a sheet the buttons open stay with the sheet: React events bubble through portals,
so the viewer acts only on events from its own DOM, and the sheet keeps the photo it was opened on.

Which items get them: a sent photo or video (its address is `https:`). An item still on its way has only a page-local
`blob:` preview the shell cannot fetch, and one the viewer could not draw (`broken`) has nothing to
offer, so both buttons show but are disabled. On a video the buttons are named for a video ("Save
video", "Share video") rather than a photo, so a screen reader says what will be saved. While a save
or share runs for an item, its other button is disabled and the one working shows a spinner, or a
ring once the download's length is known. The working one stays focusable and only ignores presses,
so keyboard and screen-reader focus does not drop out of it, and the ring is a `progressbar`. A
second tap inside the same frame is ignored too. The state is kept per upload
(`hooks/useImageExports.tsx`), so it survives swiping between items.

## The flow — `lib/imageExport.ts`

`exportMedia({ action, kind, url, name, signal })` with its dependencies passed in, so it is tested
without a shell. A photo and a video take the same path — the shell's `SaveToPhotoLibrary` takes MP4
as well as images — and differ only in how their toasts are worded:

1. **Download.** `runtime/transfer`'s `nativeGet` sends `StartFileTransfer` with
   `direction: 'download'`, `method: 'GET'`, a name hint and a title for the Android notification —
   never a path; the shell decides that. A start the shell never answers may still have begun, so it
   is cancelled rather than forgotten.
2. **A 403 is retried once.** The signed address expired while the room was open. The message is read
   again (`chat.getChat`) and the same upload's new address is downloaded — its original, or its
   thumbnail when it has none, the same rule the viewer opens by. A second 403, or no newer address,
   is a failure. The retry depends on the server signing a different address: one it signed moments
   ago comes back unchanged, and downloading that again would only meet the same 403.
3. **Save or share** the file the shell returned — `runtime.files.transfers.saveToPhotoLibrary(uri)`
   or `runtime.files.transfers.shareFile(uri, name)`.
4. **A `SOURCE` failure runs the flow once more from the download.** The OS may clear the shell's
   cache between the download and its use.
5. **Acknowledge** that download, after the save or share. The flow acknowledges only downloads it
   started; one that brought no file is acknowledged by `nativeGet` at once. An acknowledgement drops
   only the shell's record of the result, never the file — the file stays until the shell's daily
   sweep — so the order is bookkeeping, not what keeps the file alive.

An `INVALID` from the save or share means the shell refused a file it handed out itself. That is a
bug on one side or the other, so it is logged as well as reported as a failure.

| Outcome                                    | What the user sees                                                         |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| saved                                      | "Saved to Photos" / "Video saved" toast                                    |
| shared, or the sheet closed with no target | nothing — the sheet was the feedback                                       |
| permission refused                         | toast with an **Allow** button while the OS can still ask, or **Settings** |
| not an image the library takes             | "can't be saved" toast                                                     |
| network failure, or the download stalled   | "check your connection" toast                                              |
| any other failure                          | "couldn't save or share" toast                                             |
| save all: every item saved                 | "Saved N photos", or "Saved N" with a video in it                          |
| save all: some saved, some failed          | "M photos saved · K failed", or "M saved · K failed"                       |
| no answer within ten minutes, or cancelled | nothing — the button just comes back                                       |

Android cannot say whether a share reached a target: it answers as soon as the chooser is up, with
`completed: null`, which is read the same as a dismissed sheet. Neither is a failure, and on Android
the buttons come back while the chooser is still open.

## The waits

- **Save and share wait ten minutes** (`SHELL_USE_TIMEOUT_MS` in `@chatic/host-web-mobile-shell`), not the bridge's default fifteen
  seconds. The first save waits for the OS permission prompt, and on iOS a share answers only when
  the sheet closes, however long the user keeps it open. Messages are dispatched concurrently in the
  shell, so a long share holds nothing else up.
- **A download with no new byte for thirty seconds is cancelled** (`DOWNLOAD_STALL_MS`) and reported
  as a network failure. iOS does not fail a download whose connection dropped: its background session
  keeps it `running` and retries for as long as days. Without a window here the button would never
  come back. The window starts when the shell accepts the download and restarts whenever bytes move.
- **The window is checked against the shell before it cancels.** On iOS the page's timers keep
  counting while the app is suspended, so a save left to finish in the background meets an expired
  window on return — ahead of its own terminal event and of the catch-up. When the window runs out,
  the page asks the shell for that download first: ended, it is settled as it ended; still moving,
  the window starts again; only otherwise is it cancelled. The shell's list can know bytes no event
  reported — iOS reports progress in steps — so a download cut off part-way can take two windows
  before it is cancelled.

## Save all — `saveAllMedia`

On a message with more than one item that can be saved now, save asks first, in a sheet over the
viewer: **save this photo** (or **this video**), **save all (N)**, or cancel. N is `savable(items)`'s
length: it leaves out items still on their way, items the viewer could not draw, and every video once
this app has refused one. A message with one such item saves at once, without the sheet. A message of
photos only keeps the photo wording — "전체 저장 (N장)" counts photos; with a video among them the
sheet counts items ("전체 저장 (N개)"). Share always takes the showing item alone — the shell's
`ShareFile` takes one file.

Save all runs the flow above for each item **one after another**, in viewer order, never side by
side, so the first save's permission prompt appears once and the shell is not handed a burst of
downloads; each item keeps its own 403 retry, `SOURCE` retry and acknowledgement. A refused permission
stops the run, since every remaining item would get the same answer. Any other failure skips that
item.

One toast ends the run (`toastForSaveAll`). A run that stopped speaks for the reason it stopped, even
after some were saved. Otherwise it says how many were saved, how
many failed when some did, or — when none was saved — speaks for the last failure that had something
to say. A run of photos only keeps the photo wording; one with a video in it counts items.

An item already being saved or shared when save all starts is left to that operation. While it runs,
every item of the run is busy, so neither button can start a second operation on any of them; the
save button's ring runs across the whole set, the current download's share included, and the bar
shows which item it is on between the two buttons ("3 / 5 저장 중", a `status`).

## Closing the viewer

- **A share still downloading is cancelled**, and its sheet never opens — one that arrived after the
  user went elsewhere would cover whatever they went to. A file that lands after the close is
  acknowledged without opening the sheet. This holds however the viewer goes: closed, emptied by
  its images going away, or unmounted with the row when a push tap or a deep link leaves the room.
- **A save carries on** and shows its toast when done. It changes nothing on screen, so finishing in
  the background is what the user asked for.
- **A save all finishes the item it is on and stops** (`stopOnClose`), then shows its toast for what
  it did. Stopping mid-download would throw away a file already on its way; going on through the
  whole message after the user left could run for minutes with nothing on screen to stop it.

## In a browser tab

The same two buttons, at the same two ends of the bar, but the page moves the file
(`lib/browserMediaExport.ts`, driven by `useImageExports` when `runtime.files.transfers` is `null`):

1. **Fetch the original** (`fetchInBrowser`, `lib/fileDownload.ts`) with `mode: 'cors'`, no credentials
   and `cache: 'no-store'`. The tile or the viewer has usually loaded this very address through `<img>`,
   and that copy in the HTTP cache carries no CORS headers: a fetch answered from it fails as if the
   bucket sent none. The byte progress drives the same ring as in the app.
2. **A 403 reads the message again once** for the upload's new address, the same rule as in the app.
3. **Save** hands the bytes to the browser as a download under the upload's name (`saveFileInBrowser`,
   `lib/browserSave.ts`: a `blob:` address on an anchor with `download`). An upload older than names is
   saved as its upload id with the extension its type gives. The browser's own download UI is the
   feedback, so no toast follows. **On iOS and iPadOS the save is the share sheet instead**, whose "Save
   Image" and "Save to Files" keep the file: a home-screen web app and the in-app browsers (KakaoTalk's)
   do not download a `blob:` address, they show the file in place of the page with no way back. Safari's
   tab is treated the same, so there is one rule for iOS. A save the sheet refuses for a stale press
   keeps its bytes like a share does, and the next press saves them.
4. **Share** puts the file alone on the Web Share sheet (`lib/browserShare.ts`) — no title or text, which
   a receiving app would take as a second item. Its type comes from the response, or from the name when
   the bucket answered `application/octet-stream`, since browsers decide by type what may be shared.

**Share is offered only where the browser shares files**: `canShareFilesInBrowser()` asks
`navigator.canShare` with a stand-in PDF, once per viewer. Most desktop browsers say no, and the bar
shows save alone at its right end (`SaveShareButtons`' `canShare`).

**A share has to start within moments of the press**, and a long fetch can outlast that. The browser then
refuses with `NotAllowedError`; the page keeps the bytes it fetched for that upload and says "Ready to
share. Tap again" (`chat.attach.browserShare.again`), and the next press shares them at once. A closed
sheet says nothing. A fetch that fails — the bucket sends no CORS headers, offline, a second 403 — says
the item could not be saved or shared.

**Save all is an app feature** (`canSaveAll`): a browser asks before letting a page start several
downloads. The room's file list still saves a selection, one download after another, with one toast if
any failed. The whole file sits in memory while it is saved or shared; a long video can be hundreds of
megabytes.

The decision and its alternatives are in
[ADR-0353](../../../../../docs/adr/0353-a-browser-tab-previews-pdfs-and-saves-and-shares-media-itself.md).

## Catching up after the page was away

The shell holds each download's terminal state until it is acknowledged. When the page was suspended
or reloaded, `syncShellDownloads()` reads that list and settles each download the page still waits on.
It also acknowledges ended downloads that nobody waits for, left by a page that no longer exists.
It runs once for the page, from `GlobalBridgeListener` (`useShellDownloadCatchUp`): when the
handshake allows export, and each time the app returns to the front. Calls that overlap share one
request.

Uploads have their own catch-up (`runtime/upload/transferSync`), and each reads only its own
direction from the shared list. The upload catch-up acknowledges every ended transfer it reads. Were
it to read downloads too, it could acknowledge one whose terminal event the page missed while away;
the download catch-up would then find no record and fail a save that had succeeded.

## Where the code is

| File                                                                | Holds                                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `bridge/shellCapabilities.ts`                                       | the handshake reading                                                    |
| `bridge/shellDownload.ts`                                           | the one download registry per page, and the page's catch-up              |
| `@chatic/host-web-mobile-shell` (`files.ts`)                        | `saveToPhotoLibrary`, `shareFile`                                        |
| `runtime/transfer/nativeGet.ts`                                     | start, wait, stall window, cancel, acknowledge, list catch-up            |
| `features/channels/lib/imageExport.ts`                              | the flow above, save all, and their toasts                               |
| `features/channels/lib/browserMediaExport.ts`                       | a browser tab's fetch, save and share, and the file name it uses         |
| `features/channels/lib/browserShare.ts`                             | whether the browser shares files, and the share itself                   |
| `features/channels/lib/browserSave.ts`                              | a browser save: the download, or the share sheet on iOS                  |
| `features/channels/hooks/useImageExports.tsx`                       | the per-upload busy state, what is savable, the dependencies, the toasts |
| `features/channels/components/SaveShareButtons.tsx`                 | the two buttons, the save-all position and the save sheet                |
| `features/channels/components/MessageImages.tsx`                    | puts the buttons in the viewer, stops shares and save all on close       |
| `libs/design-system/patterns/mobile` `MediaViewer` (`renderFooter`) | the bottom bar, and `MediaViewerActionButton`                            |

The decision is recorded in
[ADR-0155](../../../../../docs/adr/0155-the-viewer-offers-save-and-share-when-the-handshake-lists-both.md).

## Not done here

- **Save or share from a tile, or from the message's action sheet.** Only the viewers have them — the
  room's, and the room file list's (`RoomFilesPage`), which offers the same two buttons for the showing
  item without save all.
- **Sharing several items at once.** `ShareFile` takes one file; widening it is a shell change.
- **Desktop.** `apps/desktop-web` has its own viewer and is not touched here.

## How to verify

```bash
npx jest --config apps/web/jest.config.js apps/web/src/app/bridge/shellCapabilities \
  apps/web/src/app/bridge/shellDownload apps/web/src/app/bridge/appBridge \
  apps/web/src/app/runtime/transfer apps/web/src/app/runtime/upload \
  apps/web/src/app/features/channels/lib/imageExport \
  apps/web/src/app/features/channels/lib/browserMediaExport apps/web/src/app/features/channels/lib/browserShare \
  apps/web/src/app/features/channels/hooks/useImageExports \
  apps/web/src/app/features/channels/components/SaveShareButtons
npx nx test @chatic/design-system-patterns-mobile -- MediaViewer
```

On a device, against the transfer test server (`scripts/upload-test-server.js`, whose GET scenarios
cover a plain image, a chunked one, a 403, a slow body and a cut-off one): open a sent photo, press
save, and find it in the library; do the same for a sent MP4; on a message of three, choose save all
and find three, with the bar counting "1 / 3", "2 / 3", "3 / 3"; press share and close the sheet, and
no toast should appear. Deny the permission and the toast's Settings opens
the system settings over the open viewer. Then cut the body off mid-download: Android reports a
network failure at once, while iOS keeps the download running until the window cancels it.

In a browser tab (the dev server, a phone browser): open a sent photo, press save, and the browser
downloads it under its name; on a phone, press share and the system sheet offers the file. A desktop
browser that cannot share files shows save alone.

The page needs a current system WebView. An Android 9 emulator image without the Play Store keeps
WebView 66, which cannot run the page at all — dev or production build.

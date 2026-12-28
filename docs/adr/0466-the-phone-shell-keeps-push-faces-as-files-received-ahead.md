# ADR-0466: The phone shell keeps push faces as files received ahead

> Status: Accepted · Decided: 2026-12-28
> · Scope: `libs/push/mobile`, `apps/mobile/src/config/pushAvatars.ts`, the Android messaging service's `DeviceSenderAvatar.kt`
> · Extends [ADR-0461](./0461-avatars-are-uploads-drawn-by-id.md): its "only visible images are read" gains one exception
> · The module doc is [push § Device photo](../../apps/mobile/docs/push/README.md#device-photo)

## Context

A chat push shows the sender's place-profile photo from this device. It used the base64 `thumbnail` of the
cached profile. A new app changes only `uploadId`, so the banner kept showing the previous face. The banner is
drawn while the app may not be running, with no session to read an upload and little time to download one.

## Decision

1. **The app receives the uploads of cached profiles ahead of any push** and keeps each as a file with its
   `uploadId` beside it. Both platforms read that file first, and a push downloads no upload.
2. **Until a file is there, the older `thumbnail` shows.** Right after an update it is mostly the same photo.
   An empty `uploadId` deletes the file and shows the older field.
3. **Receiving stays out of the way**: two at a time, only in the foreground, a few seconds after the profile
   was saved, on connections that are already open, within the existing 20 MB.
4. **The signed address is neither stored nor logged.** The download asks for `no-store` and does not use the
   file library's downloader, which logs the address on a failure.

## Rejected

- **Download when the push arrives.** The extension and the messaging service have no session, and the banner
  would wait on the network.
- **Show no face until the file arrives.** Every face would disappear for a while after the update.

## Consequences

- Unlike a screen, which reads what it draws, the shell reads every cached place profile that has an upload,
  once per photo.
- While the page holds the session instead of the app's runtime, the shell cannot read uploads and shows the
  older photo.
- A person who has just changed their photo appears with the older one until the receiving phone opens the app.

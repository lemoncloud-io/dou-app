# ADR-0461: Avatars are uploads drawn by id

> Status: Accepted · Decided: 2026-12-24
> · Scope: `libs/core/data` (`avatar.ts`, `uploadAvatar.ts`), `libs/runtime/core/src/api/avatar`, `libs/runtime/react/src/avatar`,
> `libs/host/web/browser/src/media/image` (the image cache), the image forms and avatars of `apps/web` and `apps/desktop-web`
> · Extends [ADR-0128](./0128-chat-images-are-cached-by-upload-not-by-signed-address.md): its cache moves from `apps/web` to
> `@chatic/host-web-browser` and gains an `avatar` variant
> · The module doc is [avatars](../../libs/core/data/docs/uploads/avatars.md)

## Context

Profile, account, place and room images were base64 strings inside their records. Every list, sync event and
cache row carried them again. The servers now also take an `uploadId`, the id of an image in object storage,
which `upload.read` turns into a signed address that expires after two hours.

Three things make the change more than a new field. Upload ids are numbered per server, and one screen often
mixes records of several. Servers and phone shells of the previous version stay in use and know only the older
field. And a signed address must not be kept, since it stops working and differs on every read.

## Decision

1. **One function picks a record's image.** `avatarOf` returns an upload on a named server, an inline image or
   none. Screens hold that value instead of a string.
2. **An upload id wins; an empty one does not hide a filled older field.** An older app that sets an image
   after a removal fills only the older field, and that image has to show. A removal empties both.
3. **Bytes are kept by server and id, addresses are not.** Avatars share the chat image cache with a 20 MB
   budget of their own. The cache moves to `@chatic/host-web-browser` so that both apps use it.
4. **Only visible images are read**, once each and four at a time per server.
5. **A save sends the image only when it changed**, by `uploadId` alone. The base64 is not stored beside it.
6. **Support is checked before anything is uploaded.** A shell without upload reads, or a server that does not
   echo `isPublic: true`, gets base64 as before.

7. **The old field stays in this device's copy of the record** until the server's answer replaces it. It is
   shown only while the uploaded image loads or when it cannot be loaded.
8. **The page's half (cache, fetch, PUT) is handed in with `configureAvatars`**, not added to the host ports: it
   is not a platform's choice, since every page uses the same one.

## Rejected

- **Store the signed address in the record.** It expires, and every read would rewrite the row.
- **Write both fields while versions overlap.** Older apps would show new images, but the records would keep
  the weight this removes, and the two could disagree.
- **Treat an empty `uploadId` as removed, whatever the older field holds.** It hides an image set by an older
  app from everyone.

## Consequences

- An older app keeps showing the previous image, or initials, after a new app changes it.
- An image changed by an older app after a newer one set an `uploadId` stays hidden until the server
  reconciles the two.
- The phone app saves and shows uploads only once a shell with upload reads is installed.
- The invite screens before sign-in, and mini apps, still depend on the older field, so it cannot be removed yet.

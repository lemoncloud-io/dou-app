# avatars — profile, account, place and room images

> Status: Live on web and desktop · Overview in [uploads](./README.md) · Canonical code: [`avatar.ts`](../../model/src/avatar.ts) (which image a record shows), [`uploadAvatar.ts`](../../repositories/src/uploads/uploadAvatar.ts) (the upload), `libs/runtime/core/src/api/avatar/` (saving and loading; the loader and the configured host sit in the runtime instance, `src/engine/avatar/`), `libs/runtime/react/src/avatar/` (drawing) · Decision: [ADR-0461](../../../../../docs/adr/0461-avatars-are-uploads-drawn-by-id.md)

A record names its image by `uploadId`. The older field, a base64 string or an outside address in `thumbnail`
(`photo` on an account), is still read and is written only where uploads are not supported.

## Which image a record shows

`avatarOf` turns one record into an `AvatarRef`, and no screen reads `thumbnail` or `photo` itself.

| `uploadId`           | older field | Result                                          |
| -------------------- | ----------- | ----------------------------------------------- |
| a value              | any         | `upload`, with the older field kept as `legacy` |
| `''`, `null` or none | a value     | `inline`                                        |
| `''`, `null` or none | empty       | `none`                                          |

- **`cid` is the server the record came from.** Each server numbers its own uploads, so an id alone names no
  image. An account's image is on the relay; a place profile's is on the place's cloud.
- **A screen that falls back across records** applies the rule to each record in turn (`firstAvatar`), never
  to a string merged from several.
- **An empty `uploadId` does not hide a filled older field.** An app that only knows the older field leaves
  `uploadId` empty when it sets a new image after a removal, and that image has to show. A removal therefore
  empties both fields.

## Drawing

`AvatarSource` (one image) and `useAvatarImages` (several) turn a ref into a `src`.

1. The page's image cache, under `<cid>/<uploadId>/avatar`. An upload's bytes never change, so a kept copy
   is never stale.
2. Otherwise `upload.read` on that `cid`'s connection answers a signed address, which is fetched and kept.
   The address lives in memory only: never in a record, IndexedDB or SQLite.

- **Only what is on screen is read.** `upload.read` takes one id, so a member list must not send one request
  per member. The same image is asked for once, and at most four reads run per server. The exception is
  the phone shell, which receives faces ahead for its push banners ([On a push](#on-a-push)).
- **While loading, and after a failure, `legacy` shows**, else the initials or glyph. A broken image is never
  drawn: the caller reports a failed `<img>` with `reject`.
- **403 from the signed address** reads the upload once more. **403 or 404 from `upload.read`** is not asked
  again for ten minutes. A dropped connection is tried again once it is back.
- **A cloud with no open connection shows `legacy`.** No connection is opened for a picture.
- **The invite screens before sign-in read the older field directly.** The invited person has no session on
  that cloud, so they cannot send `upload.read`.

## Saving

A form holds an `AvatarChange`: `undefined` untouched, `null` removed, or the picked file with its preview.
The upload starts on Save, so a cancelled pick leaves nothing on the server.

| Change    | Fields sent                                 |
| --------- | ------------------------------------------- |
| picked    | `uploadId` only                             |
| removed   | `uploadId: ''` and the older field `''`     |
| untouched | neither, so a rename never resends an image |

`uploadAvatar` is the only path that uploads one, because it sets `isPublic: true`, which cannot be changed
later. Without it only the uploader could see the image. Chat attachments never set it.

The runtime's `uploadPublicImage` takes the same path for an image that is no avatar, the thumbnail and cover of a
[mini app](../remote/socket.md#mini-app). It answers the id alone. Those fields have no older form, so where an
avatar would be saved as base64 it fails instead. `uploadedImageAddress` answers the signed address of such an image, for a
shell that draws it outside the page.

- **The target server is fixed when the upload starts**, and a cloud, place or account switch meanwhile fails the save.
- **An upload gets 30 seconds.** Past that it is aborted and the save fails, so a dialog is never held by a
  transfer that does not answer.
- **Any failure leaves the record as it was** and is shown. If only the save failed, the next try reuses the
  id already stored.
- **An older server** answers `upload.start` without `isPublic: true`. Nothing is PUT, the image is saved as
  base64, and that server is remembered until the app restarts. An error is a failure, not an older server.
- **An older phone shell** has no upload read (`RUNTIME_NOT_AVAILABLE`). That is checked before uploading,
  and the image is saved as base64, so nobody saves an image their own app cannot show.

On the desktop, a place profile that never had an image is offered the account's, and Save stores a copy.
If the account's image cannot be read, the profile stays without one. A removed image, or a profile that could not
be loaded, is left alone.

## On a push

A push banner is drawn while the app may not be running, so it cannot read an upload. The phone shell
receives the uploads of cached place profiles beforehand and keeps them as files:
[push § Device photo](../../../../../apps/mobile/docs/push/README.md#device-photo)
([ADR-0466](../../../../../docs/adr/0466-the-phone-shell-keeps-push-faces-as-files-received-ahead.md)).

## Not covered

A mini app receives records as they are and has no upload read, so it sees `thumbnail` only.

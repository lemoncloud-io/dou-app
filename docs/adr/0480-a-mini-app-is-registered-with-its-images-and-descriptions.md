# ADR-0480: A mini app is registered with its images and descriptions

> Status: Accepted · Decided: 2026-12-30 · Implemented: `feat/mini-app-register-images`
> · Scope: `apps/web/src/app/features/miniapps/` · `libs/core/data/api/src/socket-data-sources/MiniAppSocketDataSource.ts` ·
> `libs/runtime/core/src/api/avatar/saveAvatar.ts` · `libs/design-system/patterns/mobile/src/media/PhotoCropScreen.tsx`
> · The module doc is [apps/web miniapps](../../apps/web/docs/feature/miniapps/README.md#the-details)

## Context

A mini app was a name and an address. Since [ADR-0477](./0477-the-mini-app-screens-no-longer-read-a-mini-apps-page.md)
the app no longer reads the page behind it, so every tile was a letter. The server now keeps a thumbnail, a cover,
a short and a full description, and shows one that is turned off to the person who registered it alone.

## Decision

1. **Registration asks for all of them**, on the second step, and for who can see it, public at first.
2. **Editing is a screen, not a sheet**, at `/miniapps/edit/:id`, with the same fields. Two images, a crop and
   500 characters do not fit a sheet that a downward swipe closes.
3. **What was empty may stay empty when editing.** Mini apps registered before have no images. Asking for them
   would block a rename. A field that was filled cannot be emptied.
4. **Images are uploaded when the form is sent**, as avatars are, through the same public upload. They are cropped
   and reduced on the device to 512×512 and 1280×720 JPEGs within 1MB.
5. **Private is the switch there already was** (`state$.use`), renamed. Turning it on asks first.
6. **All of it stays behind `feature.miniApp.tabV2`.** The list and its sheet, which production draws, do not change.

## Alternatives

- **Upload as soon as a photo is picked.** Sending would be quicker. Every abandoned form would leave public
  files on the server with nothing to remove them.
- **Refuse photos smaller than the written size.** An icon of 300 pixels still reads well on a 64-pixel tile, and
  the person may have no larger one.
- **Fall back to base64 on an old server, as avatars do.** The mini app fields take only an upload's id.

## Consequences

- Registering takes longer: two photos are cropped and sent.
- Where the shell owns the session, its runtime writes the fields. A phone app or DoU Studio built before this
  drops the new ones: the mini app is registered with its name and address, and draws its letter. One too old to
  upload an avatar cannot upload these either, and the image field says so.
- The cover and the full description are kept but shown on no screen but the edit screen until there is a detail
  screen.

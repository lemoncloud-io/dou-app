# @chatic/feature-channels

**The part of a channel's webhook settings that does not depend on a screen**: reading a channel's
webhook list, issuing, pausing, re-dating and deleting a webhook, and the days behind the expiry presets.
apps/web and apps/desktop-web draw their own webhook sections over it; before this package each app held
its own copy of the list hook and the presets.

Tags: `layer:feature` · `platform:any` · `formfactor:any`. A feature package takes no React
([ADR-0444](../../../docs/adr/0444-ui-bridge-feature-and-app-layers-take-only-the-layers-they-use.md)), so
the list is a plain controller with `subscribe` and `getState`, and each app wraps it in a hook of a few
lines with `useSyncExternalStore`. Why the package exists and what stays in the apps:
[ADR-0446](../../../docs/adr/0446-a-feature-shared-by-two-apps-keeps-its-headless-logic-in-a-feature-package.md).

| File                 | Holds                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `channelWebhooks.ts` | `createChannelWebhooks` — the list, its `loading` / `ready` / `error` / `unavailable` status and the writes |
| `webhookExpiry.ts`   | `WEBHOOK_EXPIRY_DAYS`, `WebhookExpiryPresetId`, `expiresAtForPreset` (`0` is never)                         |

The rest of the channels feature stays in each app: the two apps' member, invite and settings code shares
too little to be worth a package.

## The webhook controller

`createChannelWebhooks({ repository, isUnavailable })`:

- `repository()` is read on every call, so the app hands the current webhook repository and a session
  switch needs no new controller.
- `watch({ channelId, isVerified })` is the app's effect: it empties the list, and with a channel sets
  `loading` and, once the socket is verified, reads the list. It returns the cleanup, which drops an
  answer still on its way. Without a channel the status is left as it was. The app calls it again when
  the channel, the verified flag or the repository changes.
- `retry()` runs the last watch again.
- A write changes a row only after the repository accepted it; a refusal rejects and leaves the row.
  `issue` hands the token back and keeps only the webhook.
- `isUnavailable(error)` decides when a failed read is `unavailable` rather than `error`. apps/web passes
  its `RUNTIME_NOT_AVAILABLE` check and hides the section on it; desktop-web passes none, so such a
  read shows its error line there.

## What each app still chooses

| Choice                              | web                                     | desktop-web                              |
| ----------------------------------- | --------------------------------------- | ---------------------------------------- |
| A read the installed app cannot run | `unavailable`: the section is not drawn | `error`: the error line with "Try again" |
| Expiry preset labels                | `chat.settings.webhooks.*`              | `channels.webhooks.*`                    |

The first row is drift, not a product choice: hiding the section is the safer answer, since "Try again"
cannot succeed until the app is updated, and desktop-web is to take web's behaviour in its own change. The
labels follow each app's translation layout.

## Tests

`npx nx test @chatic/feature-channels` (jest, no runtime needed). apps/web's jest finds the package through
the `^@chatic/feature-(.*)$` mapper line; desktop-web's vitest reads `tsconfig.base.json`.

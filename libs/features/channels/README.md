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

`createChannelWebhooks({ repository })`:

- `repository()` is read on every call, so the app hands the current webhook repository and a session
  switch needs no new controller.
- `watch({ channelId, isVerified })` is the app's effect: it empties the list, and with a channel sets
  `loading` and, once the socket is verified, reads the list. It returns the cleanup, which drops an
  answer still on its way. Without a channel the status is left as it was. The app calls it again when
  the channel, the verified flag or the repository changes.
- `retry()` runs the last watch again.
- A write changes a row only after the repository accepted it; a refusal rejects and leaves the row.
  `issue` hands the token back and keeps only the webhook.
- A read the runtime answers with `RUNTIME_NOT_AVAILABLE` (an installed app built before the webhook
  methods) is `unavailable`, and both apps leave the section out, since only an app update can make that
  read succeed. The controller then reads nothing more and stays `unavailable` until `repository()`
  hands a different repository, so a reconnect does not draw the section again for a moment. Any other
  failed read is `error`, with "Try again".

## What each app still chooses

| Choice               | web                        | desktop-web           |
| -------------------- | -------------------------- | --------------------- |
| Expiry preset labels | `chat.settings.webhooks.*` | `channels.webhooks.*` |

The labels follow each app's translation layout.

## Tests

`npx nx test @chatic/feature-channels` (jest, no runtime needed). apps/web's jest finds the package through
the `^@chatic/feature-(.*)$` mapper line; desktop-web's vitest reads `tsconfig.base.json`.

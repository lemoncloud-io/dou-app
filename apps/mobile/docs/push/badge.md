# App icon badge

The app-icon badge count's lifecycle — foreground totals from web, background increments in
native, and reconciliation on foreground return. The push receive pipeline itself is in
[README.md](./README.md).

## Why native has to increment

The web's `UnreadBadgeRunner` (`apps/web/src/app/features/home/UnreadBadgeRunner.tsx`) is the
badge's original writer: it sums unread over **every cloud the account is in** — the active one and
each cloud off screen, all counted from their own cache — and pushes an absolute count over
`runtime.appShell.iconBadge.set(n)` (the `SetBadgeCount` message). A cloud off screen stays current because its socket asks for a
channel delta once a minute, so the foreground total already includes a message that arrived in
another cloud without a switch. That only holds while the sockets are alive — i.e. in the
foreground. Once the OS suspends the app, the sockets and every periodic sync stop, and the badge
freezes at its last foreground value.

The only place code runs while the app is backgrounded is the OS push handler — iOS's
Notification Service Extension (NSE) and Android's `ChaticFirebaseMessagingService`. So a
background badge bump has to happen there, in native code, without JS.

## Single source of truth: a native shared counter

Both writers converge on a counter kept in native shared storage.

| Writer                   | When        | Effect                                                                                                    |
| ------------------------ | ----------- | --------------------------------------------------------------------------------------------------------- |
| Web re-aggregation       | Foreground  | Writes the absolute total `T` into the counter. iOS paints it; Android spreads it over the notifications. |
| Native push handler      | Background  | `+1` per chat push. iOS sets the badge; Android gives the new notification its share.                     |
| Web foreground reconcile | App resumes | Re-writes the true total `T'`, correcting background drift.                                               |

**Android has no icon badge to write.** notifee's `setBadgeCount` and `getBadgeCount` are no-ops off iOS.
A launcher derives the number from the notifications on show, each carrying its own `number`, so on Android the
counter is only the total and the shade is where it becomes visible. See
[Android: the notifications add up to the total](#android-the-notifications-add-up-to-the-total).

Neither background handler can read "what the badge currently shows" — iOS's NSE has no access to
`applicationIconBadgeNumber`, and Android exposes no API to read the launcher badge back. Both
increments therefore start from a **base the handler stores itself**, seeded from the foreground
side. How that base gets seeded differs by platform:

- **iOS** — the app process can read the live badge, so `sceneWillResignActive` captures
  `applicationIconBadgeNumber` into an App Group as the app backgrounds. JS never has to push it.
- **Android** — the app can't read the launcher badge, so the web explicitly writes it: every
  `setBadgeCount` call also calls `BadgeSyncBridge.setBase(n)`, which persists into
  `SharedPreferences` via the `BadgeSync` native module.

## Flow

```mermaid
flowchart TD
    subgraph FG["Foreground (socket live)"]
        Web["UnreadBadgeRunner: aggregate unread T"] -->|"setBadgeCount(T)"| Notifee["notifee badge = T"]
        Web -->|"BadgeSync.setBase(T) — Android only"| StoreA["Android SharedPreferences badge_count = T"]
        StoreA --> Spread["notifications on show re-numbered to add up to T"]
        Read["room read"] -->|"ClearRoomNotifications — Android only"| Cancel["that room's notifications cancelled"]
        Cancel --> Spread
    end

    subgraph BG["Background (app suspended, socket dead)"]
        PushI["iOS chat push"] --> NSE["NSE: app_active=false → badge_count+1"]
        NSE --> BadgeI["banner.badge = T+1"]
        PushA["Android chat push"] --> FCM["FirebaseMessagingService background branch"]
        FCM --> Inc["BadgeStore.increment()"]
        Inc --> BadgeA["new notification number = T+1 - sum of the others"]
    end

    subgraph RESUME["Foreground return"]
        Active["iOS didBecomeActive: badge=0, app_active=true"]
        Resign["iOS willResignActive: app_active=false, badge_count = live badge captured"]
        Reconcile["UnreadBadgeRunner: OnBackgroundStatusChanged(isForeground) → setBadgeCount(T') re-push"]
    end

    FG -.->|"app backgrounds"| Resign
    Resign -.-> BG
    BG -.->|"app opens"| Active
    Active -.-> Reconcile
    Reconcile -.-> FG
```

## What increments, and what doesn't

The same three rules apply to both iOS's NSE (`applyBadgeIncrementIfNeeded`) and Android's FCM
service (`isChatChannel` plus its background branch):

- **Chat channels only**: `dou_chat` and `dou_chat_muted`. Muted counts too — the web's unread
  aggregation does not exclude muted channels, so this keeps them consistent. `dou_notice`,
  `dou_marketing` and `dou_cloud` never increment the badge.
- **Foreground guard**: in the foreground the web already updates the badge over the socket, so
  native increments are skipped to avoid double-counting. iOS checks the App Group `app_active`
  flag; Android checks `isAppInForeground()`.
- **Silent pushes are excluded**: a silent push shows no banner and does not touch the badge.

## Platform detail

### iOS — App Group shared counter

- App Group `group.io.chatic.dou` is registered on both the app (dev/prod) and NSE entitlements.
- App Group keys: `badge_count` (Int), `app_active` (Bool).
- `SceneDelegate.sceneDidBecomeActive` (through `AppDelegate.didBecomeActive`) clears the badge to 0 and sets `app_active = true`.
- `SceneDelegate.sceneWillResignActive` (through `AppDelegate.willResignActive`) sets `app_active = false` and captures the live badge
  into `badge_count`.
- `NotificationService.applyBadgeIncrementIfNeeded` (NSE) increments `badge_count` and sets
  `content.badge` only when the channel is chat and `app_active` is false.
- **Provisioning (manual, outside the code)**: the Apple Developer portal needs the App Groups
  capability enabled and the provisioning profiles reissued for all four app ids (app × NSE, dev ×
  prod). Confirm `group.io.chatic.dou` is attached under Xcode's Signing & Capabilities.

### Android — SharedPreferences shared counter

- `BadgeStore` (`chatic_badge` prefs, key `badge_count`) exposes get/set/increment.
- `ChaticFirebaseMessagingService`'s background branch (chat, non-silent) counts the
  message (`ChatNotifications.countNew()`) before it loads the sender's image, so a total the web syncs meanwhile
  replaces it, then posts through `postNew()`, which reads the total and numbers the notification in one lock.
- **Launcher-dependent**: whether the number renders at all depends on the launcher, the same
  limitation notifee has upstream. Launchers without number support show only a dot.

## Android: the notifications add up to the total

`ChatNotifications` owns the chat notifications on show: channel `dou_chat` or `dou_chat_muted`, and not a group
summary. A launcher that adds the numbers up then shows `T`. Each notification used to carry the running count, so
twenty of them added up to 210. One that only counts notifications ignores the numbers and is helped by the
clearing below alone. That Samsung's launcher adds them up is an assumption, not yet measured on a device.

- **A new push** raises `T` by one and gets `max(1, T - sum of the others)`. A notification with no number counts as 1.
- **A total from the web** gives the newest notification `max(1, T - (n - 1))` and every other 1. Only those whose
  number changes are posted again, under the same tag and id, with `setOnlyAlertOnce(true)` so nothing sounds, and
  only if still on show at that moment, so a dismissed one does not come back.
- **`n` notifications add up to at least `n`.** When `T < n` the difference stays until the rooms are cleared.
- **Reposts go out one every 300 ms.** The system drops an app's updates past about five a second, and a shade full
  of old running counts needs one update per notification. Each step takes the lock and works the numbers out afresh,
  so a push or a newer total in between is taken into account.
- **What was just posted or cancelled is remembered for a second**, because `activeNotifications` can lag behind it.
- **"Newest" is the notification's own time**, not its post time, which a repost moves.

### Clearing a read room

The web sends `ClearRoomNotifications` (`iconBadge.clearRoom`) on two occasions: a read in the open room succeeded
(`useReadMarker`), or a room of the active cloud went from unread to zero, as when it was read on another device
(`UnreadBadgeRunner`). The first waits for the read to be delivered and for the room to be still open and visible,
since a read delivered late would take a newer message's notification with it. The second follows the web's own
count, which a read lowers at once, before the server has it. A total of 0 never clears the shade: right after the app comes forward the total is not yet
synced, and `clearBadge()` stores 0 at launch without anything having been read.

The notification carries its cloud and room in its extras. One posted by an older build has none and is found by its
conversation shortcut (Android 11 and later). Both the cloud and the room must match, since room ids repeat across
clouds; `default`, `#` and an empty cloud id all mean the relay cloud here. A push from a cloud that leaves `cid`
empty is therefore not cleared when its room is read.

### Reading the logs

Every push, and every redistribution with a notification on show, logs `total`, `shown` and `sum` at `info`, with no
room id. A large `total` means the stored count is large; a `sum` well above `total` means the notifications are.

## Key files

| File                                                                                     | Role                                                                             |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `apps/web/src/app/features/home/UnreadBadgeRunner.tsx`                                   | Aggregates unread → `setBadgeCount`, re-pushes on foreground return              |
| `src/app/bridge/BadgeSyncBridge.ts`                                                      | `setBase(n)` TS wrapper — and `clearRoom` — native only on Android, no-op on iOS |
| `libs/push/mobile/src/NotificationService.ts`                                            | `setBadgeCount`/`clearBadge` keep notifee and `BadgeSyncBridge.setBase` in sync  |
| `android/.../module/BadgeSyncModule.kt`                                                  | `BadgeSync.setBase` / `getBase` native module                                    |
| `android/.../push/BadgeStore.kt`                                                         | Android shared counter (SharedPreferences)                                       |
| `android/.../push/ChatNotifications.kt`                                                  | Numbers, re-numbers and clears the chat notifications on show                    |
| `android/.../push/BadgeAllocation.kt`                                                    | The arithmetic and the room match, free of Android classes                       |
| `apps/web/src/app/features/channels/hooks/useReadMarker.ts`                              | Clears the open room's notifications after a successful read                     |
| `android/.../push/ChaticFirebaseMessagingService.kt`                                     | Bumps the counter on a background chat push                                      |
| `ios/Chatic/AppDelegate.swift`                                                           | Toggles `app_active`, captures the base on `resignActive`                        |
| `ios/ChaticNotificationServiceExtension/NotificationService.swift`                       | Bumps the App Group counter on a background chat push                            |
| `ios/ChaticNotificationServiceExtension/ChaticNotificationServiceExtension.entitlements` | NSE App Group entitlement                                                        |

## Reconciliation timeline (example)

1. Foreground: web aggregates unread `T=3` → badge 3, counter 3.
2. App backgrounds: (iOS) `resignActive` captures `badge_count=3`, sets `app_active=false`.
3. Two background chat pushes arrive: counter 3→4→5, badge 5.
4. App opens: (iOS) `didBecomeActive` clears the badge and sets `app_active=true` → the web
   reconnects, re-aggregates, and re-pushes `setBadgeCount(T')` → badge and counter both settle on
   the true value.

## Known limits

- **Android is launcher-dependent** — see above; some launchers show only a dot, never a number.
- **A room read elsewhere is cleared only if the web saw it unread.** When the push and the read both happened while
  the app was suspended, the web goes from 0 to 0 and the notification stays until it is tapped, dismissed or the
  room is opened. Rooms of a cloud that is not the active one are not watched either.
- **`FetchBadgeCount` is only true on iOS**: iOS's notifee `getBadgeCount()` reads the real
  `applicationIconBadgeNumber`; on Android it is a no-op and always answers 0. Reading Android's
  real value goes through the separate `FetchBadgeBase` message (`BadgeSync.getBase`) instead —
  the older message's meaning was left alone because the web ships ahead of the app: an older shell
  answers `NOT_FOUND`, and the web learns from that. Both messages answer "unknown" as `null`,
  never disguised as 0.
- **The web now reads the badge back**: on foreground return, and just before the first push of a
  run, it reads the device value and compares it against the **last value it pushed** — a mismatch
  is logged as a `warn` (ADR-0099, see `apps/web/src/app/runtime/logging/`). It compares against
  the last pushed value rather than the current total because the icon is expected to lag by
  design; comparing against the live total would flag every legitimate read as a divergence.
- **iOS re-background window**: if the app re-backgrounds in the short window between
  `didBecomeActive` (badge cleared) and the web's re-push, the base can be captured as 0. The next
  normal foreground self-heals it.

## Verification

- **Unit**: `BadgeAllocationTest.kt`, `BadgeSyncBridge.test.ts`, `NotificationService.test.ts` (`@chatic/push-mobile`),
  `UnreadBadgeRunner.test.tsx` (web).
- **Device (manual)**: send a background chat push, confirm the badge increments; open the app,
  confirm it reconciles; confirm muted channels count and notice/marketing don't; confirm no
  double-count in the foreground. On Android read `adb shell dumpsys notification --noredact` for the numbers.
  Swift has no unit test harness in this repo, so a device is the only check for the iOS half.

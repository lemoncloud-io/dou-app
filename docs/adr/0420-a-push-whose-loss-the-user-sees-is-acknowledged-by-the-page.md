# ADR-0420: A push whose loss the user sees is acknowledged by the page

> Status: Accepted · Decided: 2026-12-14 · Scope: `libs/foundation/bridge-messages/`, `libs/bridge/`, `apps/web/src/app/bridge/`, `apps/mobile/src/app/webview/`, `apps/desktop-studio/crates/bridge-host/`

## Context

Native→web pushes are fire-and-forget. iOS reclaims a backgrounded page's content process and reports
it only when the app runs again, so a notification tap that wakes the app can send its `OnNavigate`
into a page that is already gone, or into the page the crash reload is still loading. The reload then
boots to home and the tap is lost. Production logs from 0.32.5–0.32.6 showed this on about one tap in
fourteen.

The first fix held the navigation in the mobile shell: a 10-second window re-sent the last
`OnNavigate` when the crash reload started, and a "reloading" flag held a tap that arrived during the
reload. It covered the two orders that were observed, but it guessed with a time window, covered only
the main WebView's crash reload, and could not tell a navigation the page had handled from one it lost.

## Decision

1. **A short list of app events is acknowledged by the page.** `ACKED_APP_EVENTS` in
   `@chatic/bridge-messages` names them; it holds `OnNavigate` only. Other pushes stay fire-and-forget.
2. **The host keeps an acked event until the page acknowledges it.** `pushEvent` gives it an `ackId`
   and keeps the latest one per type. The page posts `AckAppEvent { ackId }` (reply `OnAckAppEvent`)
   when it has handled the event, not when it arrives; for `OnNavigate` that is when the pending
   navigation store hands it to the router.
3. **A new page triggers the resend, not a timer.** Every `WebAppReady` that lists the type in
   `ackedAppEvents` gets the kept event again with `redelivered: true`. A handshake that leaves the
   type out, or sends no list, drops it, and nothing of that type is kept while that page is current.
4. **Going to the background ends what is kept.** The mobile shell calls `dropUnackedEvents()` inside
   its `AppState` listener as the change to `background` arrives. Native events reach JavaScript in
   order, so the tap that wakes the app is always pushed after the drop; the bound is a lifecycle event
   rather than a duration.
5. **The client hands an acked event to listeners once per page.** A resend to a page that already
   handed it to a listener is dropped by `ackId`; one that reached no listener yet (the page was still
   booting) is not recorded, so the resend lands. Delivery is at least once on the wire and once in the
   page.
6. **Every main-page host answers `AckAppEvent` itself**, like `Ping`: the TypeScript host, the fake
   shell and the Tauri host. Sub WebView hosts unregister it; nothing acked is pushed to a sub page. The
   Tauri host still pushes `OnNavigate` without an `ackId`.
7. The mobile shell's reload hold (`navigationReplay`, `pushEventToNextPage`, `pushEventAcrossReload`,
   `beginPageReload`) is removed; the bridge version moves to 2.36.0.

## Alternatives

- **Keep the reload hold in the mobile shell.** Works for the observed orders, but depends on a time
  window and on the crash reload being the only way a page is replaced.
- **Acknowledge every push.** Most pushes are state the next page asks for again (device info,
  background status, runtime events); keeping them would replay a stale stream into a new page.
- **Acknowledge on arrival in the bridge client.** Simpler for consumers, but a page that dies between
  arrival and handling (the navigation waits for the router to mount) would lose the event.
- **Resend after a timeout.** A live page that is slow to mount its router would receive repeats, and
  the timer would need tuning per event.

## Consequences

- A notification tap reaches the room however the page was replaced and whichever order the
  termination and the tap arrived in.
- Each acked event type needs a consumer that calls `ackAppEvent`; an event on the list nobody
  acknowledges is resent at every handshake until the next push of that type replaces it or the app
  goes to the background.
- A page that acknowledged but died before the ack was posted gets the event again; for a navigation
  that opens the room the user tapped once more.
- The web ships first. A new web on an older app never sees `ackId` and never acknowledges; an older web
  on a new app sends no `ackedAppEvents`, so the host keeps nothing for it and it keeps today's
  fire-and-forget behaviour.
- React Native on Android can report `background` before the first resume. A cold-start tap is still
  delivered from the readiness buffer, which the drop does not touch; only its resend is lost if the
  page then dies before acknowledging it.

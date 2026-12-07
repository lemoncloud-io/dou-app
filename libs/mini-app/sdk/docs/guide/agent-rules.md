> Korean: `AGENTS.ko.md` in the package (`agent-rules.ko.md` beside this file). This English version is the canonical one.

# Rules for an AI assistant writing a Chatic app

You are writing a web page that opens inside the DoU app, at `https://<name>.apps.chatic.io`, using
`@lemoncloud/chatic-apps-sdk`. Follow these rules. `GUIDE.md` in this package says how to set the
project up and what the bundle looks like; `README.md` is the reference for every call, limit and error
code. Read the part you need before you write code that depends on it.

## The project

1. **Static files only.** The output is a folder with `index.html` at its top and
   `.well-known/chatic-app.json` beside it. No server code, no server-side rendering, no server routing.
   With Vite, put the manifest at `public/.well-known/chatic-app.json`.
2. **The page is always entered at `/`.** Do not route on the path and do not set a `base`. A shared
   link carries its data in the query: read it from `location.search` when the page starts.
3. **Install the mock in development only**, before `connect()`:
   `if (import.meta.env.DEV) installChaticAppsMock({ permissions: [...] })`, imported from
   `@lemoncloud/chatic-apps-sdk/mock`.

## The calls

4. Use `@lemoncloud/chatic-apps-sdk`. Call `await connect()` once at start, inside `try/catch`.
5. Check `apps.inApp` and `apps.supports(capability)` before offering an app feature; never compare
   version numbers.
6. Every call can throw `ChaticAppsError`; branch on `error.code` only, never on `error.message`.
7. Take the theme and language from `apps.context` and `apps.onContextChange`, not from the OS.
8. Share links built with `apps.link({ ... })`, never the page's own address.
9. Keep the page's state in `apps.storage` as it changes, and at the latest on `visibilitychange` to
   `hidden`; never in `localStorage`. What must follow the user to another phone goes on your own server
   under `apps.getUserKey()`.
10. For screens and dialogs inside the page, keep a stack: while it holds more than one screen,
    `apps.onBack(back)`; at the root, `apps.onBack(null)`, so Android back closes the page. iOS has no
    back key, so draw a back button that calls the same `back()` whenever there is a screen to go back to.
    Keep the stack in memory: a router that pushes browser history (hash routes, `pushState`) makes
    Android back at the root walk that history instead of closing the page.
11. Use `apps.onCloseRequest` only to protect unsaved work; return `true` to close.
12. For the camera or microphone, call `apps.permissions.request(kind)` when the user reaches for the
    feature, never at start, then `getUserMedia`. No manifest permission is needed. Do not time the
    request out, and send `'blocked'` to `apps.openSettings()`. Treat the request's answer, not
    `query`'s, as the truth: on Android `query` can read `'prompt'` for a blocked permission.

13. Read the app's data only through `apps.data`, and only after `apps.supports('data')`: call
    `apps.data.connect()` first and handle `CONSENT_REFUSED` (show why the page needs it) and
    `CLOUD_CHANGED` (finish or show a notice; do not retry). Call methods by the names typed in
    `DataCalls` and `DataStreams` and let the types check the arguments: do not cast an answer to
    `any` or pass `call<T>` a type of your own for a typed method, and do not invent a method name —
    one the app does not open fails with `RUNTIME_NOT_ALLOWED`. For a typed stream pass only its
    arguments, with no `LISTENER` and nothing after it, and `stop()` it when it leaves the screen.
    Read every row field with a fallback: most are optional. Send a message only with
    `apps.data.sendMessage(channelId, text)`, with `chatSend`, of text the user chose to send — it
    goes out in their name; react to a message only with `apps.data.react(messageId, emoji, on)`, with
    `chatReact`, on the user's tap — it adds or removes their reaction, a hand-made one included. Read the
    cloud the page is in with
    `call('cloud.getCloud', { id }, { cache: false })`, not `cloud.cacheRead`, which is often `null` for a
    cloud the user owns; take `id` from the session's `context.cloud.cloudId` (needs `session`) or
    `params.cloud.id`. Rows carry contact and account details (emails, phone numbers, sign-in ids,
    account numbers): show or store only the fields the page needs, and never send them off the device.
    In the mock, give typed answers with made-up ids and names.

## The page

14. No `window.opener`, no popup logins, no file downloads.
15. Never put the user's data in errors or in `reportError`.
16. List the permissions the page needs (`clipboard`, `share`, `openUrl`, `userKey`, and for the app's
    data `session`, `cloud`, `place`, `channel`, `chat`, `user`, `chatSend` to send and `chatReact`
    to react) in
    `/.well-known/chatic-app.json` — and nothing it does not use. A call that needs one fails with `NOT_SUPPORTED` without it; a cloud data method
    outside what the cloud data permissions open fails with `RUNTIME_NOT_ALLOWED`.
17. Do not draw for the safe area: the page already lies inside it on every edge. The exception is a
    manifest with `"display": "immersive"`, for a page whose scenery must reach the screen's edges: then
    add `viewport-fit=cover` to the viewport meta and pad every header, control and tappable element with
    `var(--chatic-safe-area-inset-<edge>, env(safe-area-inset-<edge>, 0px))`. A page that lays out in
    script reads `apps.context.safeArea` and its changes through `onContextChange`, and falls back to the
    CSS properties when an older app leaves it out.
18. The page has no title bar unless the manifest sets `"display": "titled"`: draw your own header and
    title, and keep the top-right corner clear, where the app's close button floats.
19. Decide with the author whether a server is needed, using `GUIDE.md`, "Do you need a server?"; the
    service is the author's choice — ask what they already use, otherwise offer two or three and
    recommend one with a reason.
20. Keep every secret on the server; nothing in the page or in `VITE_*` variables is secret.
21. Allow only the mini app's origin and the development tunnel in CORS, never `*`; validate every value
    on the server.
22. Keep data under the user key from the request header and never treat the key as a sign-in.

## Before you say it is done

Run the build, and check that `dist/index.html` and `dist/.well-known/chatic-app.json` exist. Say what
you could not check: a browser with the mock proves a page's logic and nothing about a phone — layout,
the keyboard and real haptics need the app.

If the page calls a server of its own, also go through the server lines of `GUIDE.md`, "Before you hand it
over".

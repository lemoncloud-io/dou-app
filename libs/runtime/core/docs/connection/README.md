# connection — the host and the connection-state hooks

`connection/` is the React layer over the runtime's connections. It holds the host an app mounts
once, which starts and stops the engine's connection controller, hooks that read the sockets' state,
and re-exports the functions that drive the sockets outside React. Both go through the engine
(`runtimeEngine().connection`, in `src/api/connection/connectionCommands.ts`), never the socket
manager: on the phone the
sockets may live in another process. What keeps the sockets in line with the session — the slot derivation, the two
binders, background slots and write holds — is not here: it is the engine's, with no React in it,
so that the native process can run it too ([docs/engine/connection](../engine/connection.md)).

## Layout

```text
connection/
├── RuntimeConnectionHost.tsx      both hosts — one component, one switch
└── hooks/                         useHostControllers · useRuntimeSocketState · useSlotVerified ·
                                   useCloudVerified · useVerifiedClouds · useConnectivity ·
                                   useBackgroundClouds · useReclaimOwnedClouds ·
                                   useSocketWakeRecovery
```

## Usage

### Mounting the host

```tsx
<runtime.connection.RuntimeConnectionHost>{children}</runtime.connection.RuntimeConnectionHost>
```

`RuntimeHostProps` is `{ children? }` — an app passes nothing else. The host makes the engine's
two controllers once (`useHostControllers`) — the session controller and the connection controller —
and starts them, in this order:

- **The session's init, on mount.** `session.initialize()` brings the relay session up once, and the
  host renders `null` until `session.isReady()` ([docs/engine/session](../engine/session.md)).
- **The guest keep-alive, on mount** — `RuntimeConnectionHost` only, see below.
- **The connections' background half, on mount**, before the session is ready: it keeps the background
  clouds' tokens ready and their receive loops running, and before a relay session there is nothing
  for it to do.
- **The socket half starts once the session is ready.** The host renders a small `ConnectionSockets`
  child ahead of the app's children, whose effect starts the socket half — so the sockets are binding before any child's effect runs, the
  order the two binder components it replaced gave them.
- **Every later pass runs in the same commit as the screens.** `ConnectionSockets` subscribes to the
  controller's due pass with `useSyncExternalStore` and runs it (`flushSockets`) from an effect, which
  comes before the children's. A cloud switch therefore moves the active slot before a screen's
  effect reacting to the same switch reads it. Left to the controller's own microtask, the pass would
  run after React had already committed those screens.

Unmounting stops everything it started.

The device id both controllers use is the one `useDynamicDeviceId` resolves — the shell's injected id
when there is one, the page's own otherwise. They read it on each pass through `resolveDeviceIds`, so
an id the shell injects after the host mounted is picked up by the next one.

`RuntimeAuthHost` is the same component with background guest login switched off, for a console that
must not silently acquire a session. It is a second named export rather than a prop with a default
because a forgotten prop would hand a console a guest session and nothing would say so — the name is
the safeguard.

### Handing over membership

`useBackgroundClouds(cids)` and `useReclaimOwnedClouds(cids, alsoInvited)` are how an app hands the
runtime what only the app can see: which clouds the account belongs to, and which owned clouds are
cached as invited. They pass them to the engine (`setBackgroundClouds`, `setOwnedClouds`); when to
re-issue an owned cloud held as an invitee — on a list change, and on each cloud token commit — is
the engine's. The background slots built from them are described in
[docs/engine/connection](../engine/connection.md#background-slots).

`useBackgroundClouds(null)` hands nothing over: the app does not know the membership yet, and the
runtime keeps the list it has. An empty list is an answer and withdraws every background cloud. The
two differ where the runtime outlives the page — a phone shell that runs the session keeps its sockets
across a page reload, and a reloaded page announcing `[]` before its first reads came back would tear
down every background socket only to open it again. apps/web's `BackgroundCloudsRunner` passes `null`
until both sources have answered: the cloud catalog — a failure counting only once the relay socket is
verified, since a failure before that is the stale credential the catalog's re-read follows — and the
invited-cloud cache, which counts as empty if it is still silent a few seconds after the catalog.

Unmounting withdraws the list at the end of the task, not at once, and a mount before then cancels
it. React's StrictMode runs every effect's cleanup and then the effect again on mount in development;
an immediate withdrawal there tore the background sockets down on every page load, which also made a
development build useless for checking that a real reload keeps them.

### Waking the sockets

A socket that slept can look connected while it is dead. `useSocketWakeRecovery(options)` is the one
place an app asks the runtime to recover its sockets when the user comes back. The recovery itself is
the runtime's (`recoverUnverifiedSockets` or `recoverSocketsOnResume`, the table below); the app only
says when and how much, as policy:

| Option                    | Default        | Means                                                                                                                                                                                                                                    |
| ------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`                 | `true`         | `false` attaches nothing and makes the returned `wake` a no-op (a signed-out console, a person's tab)                                                                                                                                    |
| `signals`                 | `'window'`     | `'window'` listens to `focus`, `online` and `visibilitychange`, skipping a hidden page; `'online'` listens to `online` only, skipping a hidden page the same way; `'none'` leaves the signal to the app, which calls the returned `wake` |
| `mode`                    | `'unverified'` | `'unverified'` recovers the slots that are not verified; `'resume'` also pings the verified ones, for a shell that suspends the page                                                                                                     |
| `refreshBackgroundClouds` | `false`        | also asks the background clouds for their delta on the same wake                                                                                                                                                                         |
| `throttleMs`              | `5000`         | wakes inside this window fold into one, since a return fires several signals at once                                                                                                                                                     |

The hook returns `wake`, the same function across renders. apps/web passes `signals: 'online'` and also calls
it from the shell's foreground message, with `mode: 'resume'` and the background refresh: the SDK backs off
up to 5 s between failed connects, so the browser's `online` edge reconnects at once instead of waiting for
the next try. desktop-web
keeps the defaults, enabled only where the page owns its window; admin keeps them while signed in.
Offline-first, a wake never blocks the screen: the cached lists keep showing while the sockets come back,
and a failed recovery is dropped, since the next wake or the SDK's own retry tries again.

A wake that finds nothing to recover still starts the throttle window, so a socket that drops a moment
after a wake is picked up by the next wake after the window, the SDK's retry or the app's own backstop
(desktop-web's wedge reload). A signal ignored because the page is hidden does not start the window.
`'unverified'` leaves a socket that is half-open but still reads verified to the keep-alive; only
`'resume'` pings verified sockets.

### Reading connection state

| Hook                      | Answers                                                                     |
| ------------------------- | --------------------------------------------------------------------------- |
| `useRuntimeSocketState()` | The **active** slot's `{ state, isConnected, isVerified, connectionId }`    |
| `useSlotVerified(key)`    | Is _this_ slot verified, whatever is active — for gating a slot-pinned call |
| `useCloudVerified(cid)`   | The same, named by cloud id — a missing id is the relay                     |
| `useVerifiedClouds()`     | Every cloud whose slot is verified — for work that spans all of them        |
| `useConnectivity()`       | What to tell the **user**: `online` · `reconnecting` · `offline`            |

The hooks read one snapshot, the engine's (`active`, the active slot's socket; `verifiedSlots`,
every bound slot that is verified, in slot order; and `online`, the platform's network signal where the
sockets run), which keeps the same objects until something in it changes.

### Outside React

| Function                                                  | Does                                                                                      |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `getRuntimeSocketState()`                                 | the active slot's socket at the moment of the call — a click, a timer                     |
| `waitUntilVerified(slot?, timeoutMs?)`                    | `true` once that slot (the active one when none is named) is verified; `false` on timeout |
| `onServerEvent(type, listener, { slot? })`                | the server's pushes of one type, from one slot or the active one                          |
| `onServerMessage(listener)`                               | every frame the active slot receives, across reconnects                                   |
| `observeSocketRequests(observer)`                         | every settled request, for a sampled timing                                               |
| `getSlotStatuses()`                                       | every bound slot's status (async) — a debug screen's, not a gate                          |
| `reconnectSocket()`                                       | closes the active socket as a manual stop — the SDK does not redial it on its own         |
| `recoverUnverifiedSockets()` · `recoverSocketsOnResume()` | recover the slots that are not verified; on resume, ping the verified ones too            |

The socket manager is not on the surface any more: everything an app did with it is one of these.
`onServerMessage` crosses the bridge as a stream, so desktop-web's list refreshes and frame log work
on a page that mirrors the Electron shell's engine as well as on one that runs the runtime itself. The relay account's profile, which
an app used to read and write on the relay slot directly, is the session commands
`runtime.session.fetchAccountProfile` and `updateAccountProfile`.

`useConnectivity` is a display verdict, not an auth verdict — its truth table is the app API's
`deriveConnectivity`, and the hook only feeds it the engine's online signal and the socket hooks — which is why it was never folded into
`deriveAuthStatus`: it answers "what do we say", while `AuthStatus` answers "what does the runtime
do". It reads the platform's online signal off the engine's connection snapshot (`online` — the
transport's `readOnline`, `navigator.onLine` in a page, NetInfo in the app). Its truth table encodes one asymmetry — that flag is a **strong negative** and an
**unreliable positive** (`true` only proves an interface is up). So with the browser online, a closed
socket reads as **reconnecting, not offline**: the fault is ours, and telling the user to check their
wifi sends them after the wrong thing. Boot (`state === 'idle'`) reads as `online`, because nothing
has been attempted yet. When the link counts as down is the transport's rule:
[When is the link down](../../../../core/transport/docs/socket/README.md#when-is-the-link-down).

### What not to do

- **Do not keep connections in line with the session from a hook.** That is the controller's job, in the engine; a hook here reads state or hands the runtime what only the app knows.
- **Do not reach for the socket manager.** It is not on the surface; on the phone it is not in the page's process at all. What a screen needs from the sockets is above.

## Further reading

- [docs/engine/connection](../engine/connection.md) — the controller this host starts, how the slots are derived, background slots and write holds, the two binders
- [`@chatic/transport` socket doc](../../../../core/transport/docs/socket/README.md) — the manager, slot keys, the active pointer, state and failure reporting

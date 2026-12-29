# routing — the three route tables and the `ROUTES` builder

`apps/web/src/app/routes` centralizes router creation, the authenticated/unauthenticated split, and
error handling. `routes/index.tsx` builds one of two route sets straight off
`runtime.session.useSessionAuth().isAuthenticated`:

```ts
const baseRoutes = isAuthenticated
    ? [...privateRoutes, ...commonRoutes, { path: '*', element: <Navigate to={ROUTES.root} replace /> }]
    : [...publicRoutes, ...commonRoutes, { path: '*', element: <Navigate to={ROUTES.auth.login} replace /> }];
```

There is no separate auth-guard component — the branch above _is_ the guard, and it renders nothing
until `isInitialized` is true. `routes/PrivateRoutes.tsx`, `PublicRoutes.tsx` and
`CommonRoutes.tsx` hold the three tables:

- **`privateRoutes`** — behind `UnifiedLayout`, mounted only when authenticated. Eight feature
  groups are lazy-imported and composed under one `/` parent: `mypage`, `subscription`, `account`,
  `channels`, `place`, `invite`, `search`, `onboarding`. `home` is not lazy — it is the index route.
- **`publicRoutes`** — the signed-out root. It renders nothing and waits for the background guest
  login to flip `isAuthenticated`; it must not redirect to `/auth/login`, which is a shim that
  forwards back to `/` and would loop.
- **`commonRoutes`** — reachable from both states: `/auth/*`, the `/s` share-link redirect, the `/i`
  encoded-invite redirect (`EncodedLinkRedirect`, which opens the token with `@chatic/format`'s
  decoder and falls back to `/` when it cannot), and `/invite/accept` (deliberately not private, because an invite deeplink often lands before the
  background guest login finishes, and the signed-out `*` fallback would otherwise drop its query
  string).

A feature owns its own relative paths; `routes/` composes them by importing each group's own
`routes/index.tsx` under a `<group>/*` prefix, for example:

```tsx
const MyPageRoutes = lazy(() => import('../features/mypage').then(m => ({ default: m.MyPageRoutes })));
```

`channels` is the one group fetched before it is asked for. Its import lives in
`routes/routeChunks.ts` (`loadChannelRoutes`), shared by the lazy route and the private shell, which
preloads it once the app goes idle (`usePreloadOnIdle`, or two seconds after mount where there is no
idle callback, as in the iOS WKWebView). The home list does not load it itself: features do not
reach each other, and the idle preload has it in hand well before a first tap is likely. The room is
the screen opened most, and without the preload the first room of a session waited about a second
for this chunk before it could mount. A preload that fails is swallowed; the route meets the same
failure when it loads, and reports it there.

## Entry guards, ranking and boot marks

- **`/invite/accept` outranks `invite/*` on purpose.** The private set has an `invite/*` splat and the
  common set adds the accept path after it. React Router ranks by score (a static segment adds, a splat
  subtracts), not by array order, so the accept screen wins although the splat is registered first. If a
  router upgrade or a path change ever flipped that, the sender routes would swallow the accept screen and
  the invite would vanish without an error. `inviteAcceptRoute.test.ts` mirrors the shape of both sets to
  pin it; keep it in step with `CommonRoutes.tsx` and `PrivateRoutes.tsx`.
- **The accept route is not lazy.** It is the invitee's first screen, so there is no chunk fetch to put on
  that path.
- **Share and encoded links are separate routes.** `/s?code=…` and `/i?t=…` carry the invite differently
  enough that one component would branch on the query anyway, and `/s` must keep reading its links exactly
  as it does. Both redirect to `/` with the query, never straight to the accept page: whether to hand off
  belongs to `InviteEntryGate` alone, and shortcutting it would skip first-run onboarding priority. The
  encoded redirect logs the token's shape, never the query: a bare `?t=…` escapes the logger's URL
  masking, and the token holds the invite code. A payload with no coordinates must not be read as relay;
  where it should land instead (home, or a screen saying the link is incomplete) is a product decision not
  yet made.
- **`InviteEntryGate` holds the redirect, not the accept screen.** During first run it renders its children
  and leaves the query alone, so completing onboarding re-renders the gate and the invite proceeds from
  there. It sits at the root of both route sets; the signed-out one renders nothing while it holds.
- **Mini app routes are registered whatever the toggle says.** They read `feature.miniApp.tab` themselves
  and send a build where it is off to home, so an address typed by hand opens nothing.
- **A lazy route still loading is not the first screen.** The private shell keeps the boot cover over its
  skeleton, so a cold start lands on the route itself.
- **Device pairing is its own feature but lives under `/mypage` in the address bar.** A static path
  outranks `mypage/*`, so the router picks the pairing routes first.
- **Boot marks.** The router unblocking (`isInitialized`) marks `session-initialized` and tells the boot
  cover the first route has mounted, which is when it may start counting down to the first painted
  screen. A router error screen is a screen: it releases the cover so the error is seen instead of
  waiting for the cap.
- **Route observers live here because nothing above can reach the router.** One effect feeds both the
  route trail (where the person has been; the feedback screen is reached from MyPage, so its own pathname
  says nothing about where the bug was hit) and the reconstructed history stack (what back will do); a
  second feeds screen statistics (`screen_view`, per-screen long tasks).
- **Overlays mounted in the private shell** (`AddCloudFlowHost`, the place-deleted notice, the find-me
  sheet host) are here because they navigate or must show above every private screen, and because
  features do not import each other. They render nothing and run no queries until something raises a
  request.

## The `ROUTES` builder — the one source of absolute paths

`apps/web/src/app/routes/paths.ts` is the single source of truth for every absolute path. A path
with no parameter is a string constant; a parameterized path is a builder function, so the
compiler enforces its argument types and the template lives in one place:

```ts
export const ROUTES = {
    root: '/',
    channels: {
        root: '/channels',
        room: (channelId: string) => `/channels/${channelId}/room`,
        settings: (channelId: string) => `/channels/${channelId}/settings`,
        // …thread, invite, inviteLink
    },
    place: {
        detail: (placeId: string) => `/place/${placeId}`,
        // …settings, settingsDetail, settingsEdit, settingsProfile, settingsChannels
    },
    mypage: {
        root: '/mypage',
        account: {
            info: '/mypage/account',
            edit: '/mypage/edit',
        },
        // cloud OWNERSHIP, distinct from `account` (login credentials); one cloud's tree below the list
        cloud: { manage: '/mypage/cloud-manage', hub: (id) => …, edit: (id) => …, detail: (id) => …, places: (id) => … },
        settings: {
            root: '/mypage/settings',
            notifications: '/mypage/settings/notifications',
            lab: '/mypage/settings/lab',
        },
        policy: {
            root: '/mypage/policy',
            terms: '/mypage/policy/terms',
            licenses: '/mypage/policy/licenses',
            privacy: '/mypage/policy/privacy',
        },
    },
    // …auth, account (signup/reset-password), invite, search, subscription, onboarding
} as const;
```

The object tree mirrors the feature/domain boundary so it stays browsable; the URL strings
themselves are **not** nested to match (a deep link, the native bridge, and a shared external link
all depend on the literal path staying flat). Nine top-level groups exist today:
`auth account channels invite place search subscription onboarding mypage`. `debug` is not one of
them — the debug overlay is a router-independent overlay, not a route.

```ts
export const ROUTE_PARAMS = {
    channelId: 'channelId',
    placeId: 'placeId',
} as const;
```

`ROUTE_PARAMS` exists to key `useParams` generically (`useParams<Record<typeof ROUTE_PARAMS.channelId, string>>()`)
where a key name is needed as a value; a simple `useParams<{ channelId: string }>()` reads better
for the common case.

## The history stack is not here — `app/navigation/`

The route table decides which page a path renders. What the **back button** does is a different
question, and it belongs to `apps/web/src/app/navigation/`:

Import it through `app/navigation` — `index.ts` is the module's public surface and its header
carries the rest of this story. Inside:

| File                  | Owns                                                                                                                     | Touches the router |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| `stackPolicy.ts`      | The entry rule table — how an arrival is placed on the stack                                                             | no                 |
| `featureGraph.ts`     | Which feature graph a path belongs to, and how much of one is on the stack                                               | no                 |
| `stackDepth.ts`       | How deep the app is, rewinds not yet landed included, and `canGoBackInApp()` — the only answer to "can back go anywhere" | no                 |
| `stackTracker.ts`     | The reconstructed stack — read by the debug overlay AND by the graph and eviction rules                                  | no                 |
| `stackObserver.ts`    | One router subscription feeding the tracker, `utils/routeTrail`, and transition listeners                                | no                 |
| `useStackNavigate.ts` | Executes the rule table                                                                                                  | **yes**            |
| `useStackBack.ts`     | Consumes a back press and reports which branch it took                                                                   | **yes**            |
| `useScreenBack.ts`    | A screen's own back arrow: one guarded step back, or its parent screen in place when nothing is behind                   | **yes**            |

Most rules read only the top of the stack. Two do not. The first: `channels` and `place` are each a GRAPH of
screens about one instance, and arriving at channel B while standing in channel A's settings rewinds
the whole of A's graph before pushing B, so back leaves for wherever A was entered from instead of
descending through a channel the reader has left. That rule is the reason `stackTracker`'s
reconstruction is load-bearing rather than diagnostic, and ADR-0110 records what that costs.

The other rule that looks below the top is an **eviction** — the app itself sending the reader off a
screen they cannot stay on, today only the screens of a room they are no longer a member of: the room
itself, or its settings right after a leave or a delete. Every screen of that room at the top of the
stack is dead; what matters is the screen it leaves for. When that destination is the entry directly
underneath them — a push tap pushes a room above the home the reader was on — the rule rewinds, because
replacing the room with home would leave home above home and the first back press would do nothing
visible. Anywhere else, or when the entry underneath is unknown (the first entry, a hole in the
reconstruction, a destination with a query the pathname-only tracker cannot match), the lowest known
screen of the room is replaced with home.

The last column is why this is eight files and not one: exactly three may reach for the router, and
that line is checkable by grep only while they are separate files.

Depth comes from the index react-router writes into each history entry, **never** from
`window.history.length`. That value is global to the WebView and only grows — it counts entries a
redirect replaced, pages from before the app loaded, and earlier sessions — so on a long-lived
WebView it claims there is somewhere to go back to while the app sits on its first screen. Index 0
is the app's first entry and nothing else, because the router back-fills `idx: 0` when it starts.

`routes/index.tsx` mounts the observer, which is why the subscription is named here: `AppRuntime`
and the debug overlay both sit above `RouterProvider`, so the component that creates the router is
the only place that can subscribe to it.

The phone shell is told the same answer. `useBackHandler` reports `backIsTheAppsToSpend` — an
overlay is open, or `canGoBackInApp()` — through `appShell.backGesture` on every location change,
every dialog opening or closing, and at once after a rewind it took, and the bridge marks the report
`includesHistory`. That expression is exactly the negation of `useStackBack`'s `not-consumed`, and
the Android shell decides from it alone: a press it sends is one the page spends, and a press on the
first screen with nothing open stays with the shell, which may exit. The shell used to add the
WebView's own `canGoBack` for the history half instead, which does not follow the router's pushState
entries — back offered to exit from pushed screens, and was dropped on the first screen after the
two-entry rewind a sign-in by code ends with
([mobile `docs/webview/README.md` § Android back](../../../mobile/docs/webview/README.md#android-back)).

A rewind `useStackBack` takes plays the back page transition, the same one the header's back arrow
plays — that is Android's system back. iOS's edge swipe is WKWebView's and reaches the page as a `popstate`,
not through `useStackBack`.
[page-transitions.md](./page-transitions.md) has the per-platform table.

Not to be confused with `app/bridge/navigation/`, which is the push-tap seam
([bridge/push-navigation.md](../bridge/push-navigation.md)).

## Verify

```bash
npx tsc -b apps/web/tsconfig.json
grep -rn "navigate(['\"]\/" apps/web/src/app/features --include='*.tsx' | grep -v '\.test\.'
```

`apps/web/src/app/routes/paths.test.ts` pins every constant and builder output. The grep above is
the check for a hardcoded absolute path outside `ROUTES` — it returns nothing today.

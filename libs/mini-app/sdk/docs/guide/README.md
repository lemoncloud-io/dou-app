> Korean: `GUIDE.ko.md` in the package (`README.ko.md` beside this file). This English version is the canonical one.

# Building a page with chatic-apps-sdk

A Chatic app is a web page that opens inside the DoU app, over everything else, at
`https://<name>.apps.chatic.io`. You build it like any web page, and `@lemoncloud/chatic-apps-sdk`
connects it to the app: closing, the title, haptics, sharing, saving data on the device, and more.
This guide is how to set a project up and what comes out of it. The library's calls, limits and error
codes are in the package `README.md`; this guide does not repeat them.

## Before you start

You need a computer, Node.js and an AI coding tool; a phone only to see the page in the app. Each line
says how to tell it is ready.

| What                       | What it is                                                                                                                                 | Ready when                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| A computer                 | macOS, Windows or Linux, and a terminal: Terminal on macOS, PowerShell or Windows Terminal on Windows                                      | You can type into the terminal window                                                                               |
| Node.js                    | The LTS version from nodejs.org, 20.19 or later; npm comes with it                                                                         | `node -v` prints v20.19 or later, and `npm -v` a version number                                                     |
| An AI coding tool          | One that can read and edit the files of a project folder and run commands in it, such as Claude Code, Codex or Cursor; any of them will do | Opened in an empty folder and asked to run `node -v`, it tells you the result                                       |
| A phone, optional          | The DoU app and a cloud you own, only to see the page in the app                                                                           | The app's **Mini apps** tab shows a **Manage mini apps** button (see [Trying it in the app](#trying-it-in-the-app)) |
| A server account, optional | Only if the page needs a server: [Do you need a server?](#do-you-need-a-server) helps decide                                               | —                                                                                                                   |

### When you are stuck

Paste the whole error message into your AI tool, not a summary of it. Believe "it is done" only when
`npm run verify` ends with "Ready to hand over".

### The road

Ready → `init` → the idea, with the skill → the first screen, against the mock → a server, if the page
needs one → `npm run verify` → the zip → the page in the app → submitting it, which is not decided yet.
The first step, in a terminal, in the folder where the project should go:

```bash
npx @lemoncloud/chatic-apps-devtools init my-quiz
```

It asks only for the mini-app's name, makes a project that already runs and passes `verify`, and ends by
telling you to open your AI tool in the new folder and say "start". The skill takes it from there
([For an AI assistant in your project](#for-an-ai-assistant-in-your-project)).

## What you are building

- **Static files.** The app loads your page from a web address like any browser. There is no server
  of yours to run for the page itself, and no server-side rendering.
- **One page, entered at the root.** The app always opens `/`. A link carries data in its query
  (`/?level=3`), never in a path, so a page does not route on the path.
- **In the phone's own web view.** The page runs in WKWebView on iOS and the Android System WebView
  on Android, so it can use what those engines support. Check the oldest phones you mean to support.
- **Also in a browser, while you build.** The library falls back to what a browser can do, and ships a
  stand-in for the app, so you can write and try the page without a phone.

## Choose a toolchain

The library has no runtime dependencies and no opinion about the rest, so use what you know. Three
shapes work, from least to most tooling:

| Shape                           | Use it when                                   | The library comes from                               |
| ------------------------------- | --------------------------------------------- | ---------------------------------------------------- |
| One `index.html`, no build      | A small page, a prototype                     | A `<script>` tag that defines `window.ChaticAppsSDK` |
| Vite and plain TypeScript or JS | A page of its own with a few screens of logic | `npm install`                                        |
| Vite and React, Vue or Svelte   | You already build interfaces in one of these  | `npm install`                                        |

Anything that ends in static files is fine, with these limits:

- **No server rendering and no server routing.** A framework's static or single-page mode, not its
  server mode. Next.js needs `output: 'export'`, Nuxt needs `ssr: false` or `nuxt generate`, and
  SvelteKit needs the static adapter in single-page mode.
- **Do not depend on a path.** A client-side router must work with the page entered at `/`, and must
  not be needed to reach a shared link: put what a link carries in the query.
- **Do not depend on `window.opener`, popups or file downloads.** A popup opens in the same view and
  replaces the page, so a login that answers through `window.opener` cannot work, and a download is not
  handled on iOS; the package `README.md` says what to do instead.

Vite is the shortest road, and the rest of this guide uses it.

## Set up a project

`init` (see [Before you start](#before-you-start)) does all of this in one command. By hand:

```bash
npm create vite@latest quiz -- --template vanilla-ts
cd quiz
npm install @lemoncloud/chatic-apps-sdk
```

Pick `react-ts`, `vue-ts` or `svelte-ts` for the template instead if you want one; nothing below
depends on it. Replace `src/main.ts` with a page that connects:

```ts
import { connect, ChaticAppsError } from '@lemoncloud/chatic-apps-sdk';
import { installChaticAppsMock } from '@lemoncloud/chatic-apps-sdk/mock';

// A stand-in for the app in the browser, in development only. Vite removes a branch that is always
// false, so it is not in the production bundle. The controller lets you play the user's side.
if (import.meta.env.DEV) {
    const app = installChaticAppsMock({ permissions: ['share', 'userKey'] });
    Object.assign(window, { app }); // then `app.pressBack()` in the browser console
}

async function start() {
    try {
        const apps = await connect();
        document.documentElement.dataset.theme = apps.context?.theme ?? 'light';
        apps.onContextChange(context => (document.documentElement.dataset.theme = context.theme));
    } catch (error) {
        // `UNSUPPORTED_PROTOCOL` means the app is newer than this library: update the library.
        const needsUpdate = error instanceof ChaticAppsError && error.code === 'UNSUPPORTED_PROTOCOL';
        document.body.textContent = needsUpdate ? 'This page needs an update.' : 'This page could not start.';
    }
}

void start();
```

Then:

```bash
npm run dev      # the page in your browser, with the stand-in for the app
npm run build    # the bundle, in dist/
```

With React, Vue or Svelte, put the same lines where the application starts, before it renders.

### Developing in a browser

`installChaticAppsMock` turns the tab into a fake app: it answers as the app does, logs every call, and
lets you play the user's side through the controller it returns — the Android back button, a close
request, a theme change (the example above puts it on `window`, so the browser console can reach it). It grants only the permissions you list, as the app grants only what the page's manifest holds.
It proves the page's logic and nothing about a phone: layout, the keyboard, the safe area and real
haptics need the app.

## The bundle

What you hand over is a folder of static files. With Vite, that is `dist/`:

```text
dist/
├── index.html
├── assets/
│   ├── index-3fa1c9.js
│   └── index-81b2d0.css
└── .well-known/
    └── chatic-app.json
```

- **`index.html` is at the top of the folder.** It is what `/` serves.
- **Assets are named by root-relative address** (`/assets/…`), which Vite does by default. The page is
  always served from the root of its own address, so do not set a `base` path.
- **`.well-known/chatic-app.json` is the page's manifest.** The app reads it before it shows the page.
  In Vite, put the file at `public/.well-known/chatic-app.json` and the build copies it as it is.
- **Nothing else is needed**: no server code, no `package.json`, no source files. Without a build, the
  same layout holds: `index.html` and a `.well-known/chatic-app.json` beside it.

The manifest names the page and asks for what it needs:

```json
{
    "manifestVersion": 1,
    "name": "Quiz",
    "permissions": ["share", "userKey"],
    "orientation": "portrait"
}
```

A page has no bar by default: a small close button floats in the top-right corner, always, and the page
draws its own header (`"display": "clean"`). Add `"display": "titled"` to get the app's bar with the page's title and a
close button instead. A page that draws its own scenery to the screen's edges — a game, say — sets
`"display": "immersive"`: it then runs under the status bar and the home indicator, and pads its own
controls with the insets the README's Layout notes describe.

`manifestVersion` must be `1`; the app ignores a manifest it cannot read. Ask only for the permissions
the page uses — `clipboard`, `share`, `openUrl`, `userKey`, and for reading the app's data `session`,
`cloud`, `place`, `channel`, `chat`, `user` — and see the package `README.md` for what each one unlocks
and for `display` and `orientation`. Without a manifest a page still runs; it gets everything but what
those permissions unlock.

## How the page behaves in the app

These are the facts that most often surprise a page written first for a browser. The package `README.md`
has the detail on each.

- **The app can close the page at any time.** Save as you go, and when `document` turns `hidden`.
  Keep the page's own data in `apps.storage`, not `localStorage`, which goes when the system clears
  website data. What must follow the user to another phone goes on your own server, under
  `apps.getUserKey()`.
- **The page lies inside the safe area on every edge**, unless its manifest asks for `immersive`.
  There are no insets to handle; an `immersive` page handles them itself, from the
  `--chatic-safe-area-inset-*` properties in CSS, or `apps.context.safeArea` in script, which an older
  app does not send — then fall back to the CSS properties.
- **Dark mode follows the app's theme**, from `apps.context.theme`, not the phone's.
- **Share `apps.link({ … })`**, not the page's address, and read what a link carries from
  `location.search` when the page starts.
- **There is no title bar** unless the manifest asks for one, so the page draws its own header and title.
  See [Screens and Back](#screens-and-back).
- **Android back** is yours only while you set `apps.onBack(handler)`; otherwise the app decides.
- **Errors**: every call can throw `ChaticAppsError`; branch on its `code`, never its `message`.

## Screens and Back

A page with more than one screen — a menu, a game, a settings page — needs its own way back. There is
no bar and no back arrow to lean on: the only control the app gives is the small close button at the
top-right corner, which leaves the page. Android has a back key; iOS has none. So the page keeps a
stack of its screens, draws its own back button, and takes the Android back key only while there is a
screen to go back to:

```ts
const screens = ['home'];

// Take Android back while a screen is stacked; give it back at the root, where the app closes the page.
const sync = () => apps.onBack(screens.length > 1 ? back : null);

function open(name: string) {
    screens.push(name);
    sync();
    render();
}

function back() {
    if (screens.length > 1) screens.pop();
    sync();
    render();
}

sync();
```

Draw a back button in your header whenever `screens.length > 1` and have it call `back()`; at the root
draw none, since the close button is already there. In React, Vue or Svelte keep `screens` in state and
call `apps.onBack` from an effect that runs when its length changes. The same pattern closes a dialog:
treat an open dialog as a screen.

Three things to leave alone: do not set a handler at the root, so Android back still closes the page;
do not use `onCloseRequest` for navigation — it is for unsaved work; and keep the screens in memory, not
in the browser's history. A router that pushes entries (hash routes, `pushState`) gives the page a history,
and with a history Android back at the root walks it instead of closing the page. On iOS the edge swipe
only walks that history, so an in-memory stack needs the back button above either way.

Keep the top-right corner of every screen clear of your own controls: the close button floats there.

## A page that uses the cloud's data

A page opened in a cloud can read that cloud — its places, rooms, messages and members — through
`apps.data`, and post a text message. The package `README.md` lists every method, its arguments and
the rows it answers; this is how to build a page around them.

**Choose permissions by what the page shows.** Each of `session`, `cloud`, `place`, `channel`, `chat`
and `user` opens a set of reads, `chatSend` opens the send, and `chatReact` opens reacting to a message. The app does not filter what a read
answers: a page with `user`, `channel` or `chat` gets users' sign-in ids, one with `place` gets each place's owner as the
account server has them, one with `cloud` the cloud's account details. Ask for the fewest that do the
job — what the page does with what it read is its author's responsibility — and do not send any of it
off the device without telling the user.

```json
{ "manifestVersion": 1, "name": "Room stats", "permissions": ["session", "channel", "chat"] }
```

**Wait for the user.** `apps.data.connect()` is where the app asks the user whether this page may
read this cloud, and it waits as long as the user takes: show the page's own frame first, then connect.
A refusal is `CONSENT_REFUSED`: say why the page needs the data and offer to close.

```ts
const apps = await connect();
if (!apps.supports('data')) return showNotAvailableHere(); // a browser, the desktop, an old Android WebView, an older app
try {
    await apps.data.connect();
} catch (error) {
    if (error instanceof ChaticAppsError && error.code === 'CONSENT_REFUSED') return showWhyWeAsk();
    throw error;
}
const session = apps.data.session(); // CloudSession | null — null without `session`
const placeId = session?.committedSiteId ?? undefined; // undefined without `session`
```

**Read with the types.** Every method the app opens is typed, so an editor completes the names and a
wrong argument fails the build. Rows are mostly optional fields: read each with a fallback.

```ts
const rooms = await apps.data.call('channel.cacheReadList', { sid: placeId });
for (const room of rooms?.list ?? []) console.log(room.name ?? '(no name)', room.unreadCount ?? 0);
```

**Streams are a budget.** A page holds at most 16 per page load; the next `subscribe` fails `INVALID`. Subscribe for what is on screen, `stop()`
when it leaves the screen, and hold only the rows you show — an event can carry a whole list.

**The cloud can change under the page.** If the user moves to another cloud, every stream ends with
`CLOUD_CHANGED`, `onCloudChanged` fires once, and nothing answers after. Finish the page or show a
notice; do not retry.

```ts
apps.data.onCloudChanged(() => apps.finish());
```

**Send only what the user chose to send.** `apps.data.sendMessage(roomId, text)` posts in the
user's name, to a room of the place the page was opened in. Send on a tap the user made, with text they
saw. The same goes for `apps.data.react(messageId, emoji, on)` with `chatReact`: it adds or removes a
reaction in the user's name — removing takes off the user's own reaction with that emoji, even one they
added by hand — so react only on the user's tap. Reactions are limited to one per 250 ms and 60 a
minute.

**Develop against the mock.** It answers from the data you give it, typed with the same map as the
app, so an answer of the wrong shape fails the build before it fails in the app:

```ts
import { installChaticAppsMock } from '@lemoncloud/chatic-apps-sdk/mock';

const app = installChaticAppsMock({
    permissions: ['session', 'channel', 'chatSend'],
    data: {
        session: {
            context: {
                cloud: { cloudId: 'cloud-1', siteId: 'place-1', isActive: true },
                identity: { userId: 'user-1', isAuthenticated: true },
            },
            committedSiteId: 'place-1',
        },
        calls: {
            'channel.cacheReadList': () => ({
                list: [{ id: 'room-1', cid: 'cloud-1', sid: 'place-1', isNotificationEnabled: true, name: 'Lobby' }],
                meta: { total: 1 },
            }),
        },
    },
});
// later: app.sentMessages, app.changeCloud()
```

Use made-up ids and names in the mock, never a real cloud's. The mock does not know which methods the
app opens for which permission — it answers what you give it — so check `allowed` from `connect()` in
the app.

## Your own server

A page is static files, and stays that way: no server rendering, no server routing. When it needs a
server of its own — scores, saved work, anything shared between users — that server is an API on its
own origin, and the page calls it with `fetch`.

This guide does not say how to build or host the server: any service will do, and an AI tool can write
the server for the one you choose if it keeps the rules below. What is here is where the server meets
DoU — whether you need one, what it must do, how the page calls it, and how to try it on a phone.

### Do you need a server?

| Where the data has to show                                                                 | The way                       |
| ------------------------------------------------------------------------------------------ | ----------------------------- |
| On this phone only: progress, settings, the user's own records                             | **No server**: `apps.storage` |
| To the people of one room together: a poll, sign-ups, a scoreboard, a list edited together | **A server**                  |
| Still there after the user changes phones                                                  | **A server**                  |

1. `apps.storage` keeps data on this device only. Other people do not see it, and neither does the same
   person on another phone.
2. `apps.data` **reads** the cloud, sends a message and reacts to one. There is nowhere in it for a mini
   app to keep data of its own.
3. If the page needs a server, **the author chooses the service.** An AI tool first asks whether the
   author already uses one; if not, it offers two or three, with the reason for each.

### What the server must do

1. **Keep every secret on the server.** The page's bundle and every `VITE_*` variable can be read by
   anyone who opens the page.
2. **Allow only the mini app's origin** (`https://<name>.apps.chatic.io`) and the tunnel you test through
   in CORS, never `*`. A page opened as an outside page has the tunnel's address as its origin.
3. **Take the user key from the request header and keep data under it.** The key is not a sign-in.
4. **Turn off a server you no longer use.** One left running can cost money.

**Allow the page's origin.** A call from the page is an ordinary cross-origin request from
`https://<name>.apps.chatic.io`, so the server answers it with CORS headers naming that origin, and
answers the preflight a JSON `POST` sends first:

```http
Access-Control-Allow-Origin: https://<name>.apps.chatic.io
Access-Control-Allow-Methods: GET, POST, OPTIONS
Access-Control-Allow-Headers: Content-Type, X-User-Key
Vary: Origin
```

Allow your development address too while you test (see [Trying it on a phone](#trying-it-on-a-phone)),
and not `*` once the page is live.

**Tell users apart with the user key, and rely on nothing else from it.** `apps.getUserKey()` (the
`userKey` permission) answers 64 hex characters that stay the same for one device and your site. Send
it with each request and keep the user's data under it on the server. It is not a sign-in: two people
on one phone share it, and anyone who learns it can send it. Keep game progress under it, not money,
purchases or anything a user could take from another. If the page needs that, add a sign-in of your
own, with a redirect: a popup sign-in does not work in the app (`window.open` loads in the same view,
and nothing answers through `window.opener`).

**Trust nothing the page sends.** The page runs on the user's device, and anyone can call your API
directly with any body, any user key and any `params`. Check every value on the server as you would a
form on the open web. `MiniAppLaunchParams` names who is looking; it proves nothing.

**What the page read from the cloud is yours to answer for once it leaves the device.** The user
allowed the page to read the cloud with `apps.data`, not to send it elsewhere. If the page sends
members' names or messages to your server, say so in the page before it does, send only what the
feature needs, and keep it no longer than it needs.

### Calling it from the page

Keep every call to the server in one file, `src/api.ts`; the rest of the page calls the SDK as it is.

- **The server's address comes from `import.meta.env.VITE_API_URL`**, set in `.env.development` and
  `.env.production`.
- **The user key is asked for once**, with `apps.getUserKey()`, and sent as the `X-User-Key` header.
- **Where there is no key** — `NOT_IN_APP` in a browser, `NOT_SUPPORTED` in a page opened as an outside page — a
  fixed development key stands in, in development only.

The paths and bodies are the server's own; this only shows the shape:

```ts
// src/api.ts
import { ChaticAppsError, type ChaticApps } from '@lemoncloud/chatic-apps-sdk';

const API_URL = import.meta.env.VITE_API_URL;
let userKey: Promise<string> | undefined;

function keyOf(apps: ChaticApps): Promise<string> {
    userKey ??= apps.getUserKey().catch(error => {
        const noKey =
            error instanceof ChaticAppsError && (error.code === 'NOT_IN_APP' || error.code === 'NOT_SUPPORTED');
        if (noKey && import.meta.env.DEV) return 'development-user-key';
        userKey = undefined;
        throw error;
    });
    return userKey;
}

export async function api<T>(apps: ChaticApps, path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'X-User-Key': await keyOf(apps), ...init.headers },
    });
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    return (await response.json()) as T;
}
```

The manifest asks for `userKey`, so the page can call `apps.getUserKey()`.

### Trying it on a phone

- **A phone cannot reach your computer's `localhost`.** To try the page in the app it needs a tunnel,
  as in [Trying it in the app](#trying-it-in-the-app).
- **A server running on your own computer goes behind the same tunnel**, through Vite's proxy: set
  `VITE_API_URL=/api` in `.env.development` and pass `/api` on to the server. The page and the server
  then share one origin, so there is no CORS to set up and one tunnel is enough:

    ```ts
    // vite.config.ts — the server here listens on port 3000
    export default defineConfig({
        server: { allowedHosts: ['.trycloudflare.com'], proxy: { '/api': 'http://localhost:3000' } },
    });
    ```

- **The proxy runs only under `npm run dev`; the built zip has none.** Before real users get the page,
  deploy the server and put its address in `.env.production`.
- **Opened as an outside page, `getUserKey` fails with `NOT_SUPPORTED`**, so the page sends the development key
  while you try it this way. The real key comes once the page is reviewed. This works only under
  `npm run dev` through the tunnel: a build on a static host is not in development, so there the page
  gets no key and cannot call the server.

## Trying it in the app

A browser with the mock proves the page's logic; the app is the only place to see its layout, the
keyboard and real haptics. To open the page you are working on in the app before it is deployed, give
your development server an https address and add it to a cloud you own as a mini app.

1. Run the development server, and expose it at an https address with a tunnel. `cloudflared` needs no
   account for this:

    ```bash
    npm run dev                                       # Vite, on http://localhost:5173
    cloudflared tunnel --url http://localhost:5173    # prints https://<random words>.trycloudflare.com
    ```

    Vite refuses a host it does not know, so allow the tunnel's:

    ```ts
    // vite.config.ts
    export default defineConfig({ server: { allowedHosts: ['.trycloudflare.com'] } });
    ```

2. In the DoU app on the phone, with a cloud you own selected, open the **Mini apps** tab, tap **Manage
   mini apps** and then **Add a mini app**: a name, and that address (`https://…`, no port). Everyone in
   the cloud sees the list, so use a cloud of your own for trying things. Then go back to the tab and
   tap the mini app. The first time,
   DoU asks before it hands the page your name, your id in the cloud, the cloud and the place you have
   open.
3. The tunnel's address changes each time it starts: tap the mini app under **Manage mini
   apps** to edit its address.

A tunnel's address lasts as long as the tunnel. For one that stays, put a build on any static host
with https (a preview deployment on Vercel, Netlify or the like) and add that address instead: it opens
the same way, with the same limits below, but each change needs a new deployment.

Such a page is opened as an outside site, not a reviewed page, and gets less than it will once
deployed to `apps.chatic.io`:

- **Only the base requests.** Closing, haptics, Android back, the close guard, error reports,
  storage, and the camera and microphone permissions work. `setTitle` answers, but the bar keeps the
  host. `getUserKey`, `copy`, `share` and
  `openUrl` fail with `NOT_SUPPORTED`. The desktop app answers fewer still: closing, the title and
  error reports.
- **No manifest.** The app does not read the page's `/.well-known/chatic-app.json`: the bar is always
  shown, titled with the tunnel's host, and `display` and `orientation` do not apply.
- **No cloud data.** `apps.supports('data')` is `false`, so `apps.data` cannot be tried in the app this
  way. Build it against the mock, and check it in the app once the page is reviewed.
- **Its own storage.** Storage is kept per origin, so what the page stores here is not what it will
  find under its real address.

## For an AI assistant in your project

The package ships `AGENTS.md`: rules for an assistant writing a Chatic app. Assistants read an
`AGENTS.md` at the top of the project, not one inside `node_modules`, so copy it there, or point your
assistant at `node_modules/@lemoncloud/chatic-apps-sdk/AGENTS.md`.

From 0.3.0 it also ships a skill, `skill/SKILL.md` (and `skill/SKILL.ko.md` in Korean): a procedure that takes
someone who has never built a web page from an idea to a zip that passes the verifier, by asking one
question at a time. It goes in three stages — the idea, the first build, the release prep — and keeps its
plan and progress in `MINIAPP.md` at the project's top, so a conversation on another day picks up where
the last one stopped. It edits only the project's files, downloads and installs only after saying what
and asking, runs the project's own scripts, and runs a server's deploy command only when the author asks;
it never uploads or submits the page.

To use it, put the `skill` folder where your assistant reads skills from, or give it `SKILL.md` and ask
it to follow it. In a project that already installed the package, copy it from `node_modules`; in an empty
folder, fetch the file of the published version you will install:

```bash
cp -R node_modules/@lemoncloud/chatic-apps-sdk/skill ./chatic-app-skill
curl -fsSLO https://unpkg.com/@lemoncloud/chatic-apps-sdk@0.3.1/skill/SKILL.md
```

A project made with `init` already has both: `AGENTS.md` at its top, pointing at the skill on its first
line, and the skill in `.claude/skills/chatic-app/`, where Claude Code finds it. The skill's first install
needs `@lemoncloud/chatic-apps-devtools` 0.2.0 or later beside SDK 0.3.1. Then tell the assistant what you want —
"make a quiz mini-app" is enough to start. A copy does not update
with the package; the skill names the SDK version it was written for and says so when the installed one
differs.

## Before you hand it over

- [ ] `npm run build` produces `dist/` with `index.html` and `.well-known/chatic-app.json` at its top.
- [ ] `npm run verify` (or `npx @lemoncloud/chatic-apps-devtools verify`) ends with "Ready to hand over".
- [ ] Opened from a plain file server, the built page works at the root, with no path in the address.
- [ ] The page works in a browser with no app (`apps.inApp` is `false`) and with the stand-in.
- [ ] Every permission in the manifest is used, and every call that needs one is guarded with
      `apps.supports(…)` or handles `NOT_SUPPORTED`.
- [ ] State is saved as the user goes, not only at a button.
- [ ] No `window.opener`, popup login, file download or server-side rendering.
- [ ] No user data in errors, in `reportError` or in the page's own logs.
- [ ] A page that calls its own server: the server's address is in `.env.production`.
- [ ] A page that calls its own server: the browser's developer tools, in the Network tab, show no secret
      in any request or in any file the page loads.
- [ ] A page that calls its own server: a call from another origin is refused, and nothing of value sits
      behind the user key alone.
- [ ] A page that calls its own server: the server checks every value it receives and refuses one that is
      too long.
- [ ] A page that reads the cloud: it asks for only the cloud data permissions it uses, handles
      `CONSENT_REFUSED` and `CLOUD_CHANGED`, and stops every stream it no longer shows.

## Deploying

How a page is submitted, reviewed and deployed to its address is not decided yet. The author's part ends
at the zip that `npm run verify` passes.

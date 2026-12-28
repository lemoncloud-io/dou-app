# @chatic/mini-app-host

**What a shell decides about a mini app page before it lets the page in**: whether a URL is a
reviewed page (`isAllowedSubWebViewUrl`, over `SUB_WEBVIEW_DOMAINS`), and what the page declares —
the meta tags of its built `/index.html` (`parseSubWebViewMetaTags`), or, for a page with none of them,
its manifest (`/.well-known/chatic-app.json`, `parseSubWebViewManifest`). `fetchSubWebViewManifest` reads
both in that order and `createSubWebViewManifestStore` caches the result per origin. A tab that lists mini
apps reads the same tags to draw a card for each, under the same rules ([Mini app cards](#mini-app-cards)). The rules
underneath — trust tiers, data limits, display names — are
[`@chatic/mini-app-protocol`](../protocol/README.md)'s.

Tags: `layer:core-lib` · `platform:any` · `formfactor:any`. A core lib, not foundation: these are
the shell's own decisions built on the protocol, not wire vocabulary, and nothing below the apps
needs them. It touches no platform: the manifest fetch takes `fetch` and a logger as arguments, so
React Native, Electron's main process and Node can each pass their own. The phone's open view and a page's storage rules are in the `@chatic/mini-app-host/mobile` subpath
([below](#the-phone-subpath)); the React Native wiring — the MMKV file each origin's storage writes to, the
screens — stays in `apps/mobile`, which re-exports both entry points from `services`. The Electron wiring — the
window, its chrome, the IPC and the page's own bridge host — stays in `apps/desktop`
(`src/main/subWebView/`), whose main bundle aliases this package and the protocol by path. The web's mini
app tab passes the browser's `fetch` for the cards (`apps/web/src/app/features/miniapps/utils/miniAppMeta.ts`).

| Export                                          | Does                                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `SUB_WEBVIEW_DOMAINS`, `isAllowedSubWebViewUrl` | the `reviewed` tier: one label under the pages' domains                                                      |
| `parseSubWebViewManifest`                       | a version-1 manifest to permissions, runtime permissions, display, orientation; anything else to `null`      |
| `parseSubWebViewMetaTags`                       | a page's meta tags to name, description, icon, permissions, display, orientation; `null` without them        |
| `readSubWebViewMetaTags`                        | the `<title>`, `<meta name>` and icon `<link>` tags written in a document, never what a script adds          |
| `resolveSameOriginUrl`                          | an icon `href` resolved against the document, or `null` when it leaves the page's origin                     |
| `fetchSubWebViewManifest`                       | reads the tags, then the manifest without them, within one 3-second limit, on the page's own origin only     |
| `createSubWebViewManifestStore`                 | one fetch per origin at a time; keeps the last good manifest, refreshes it behind each later read            |
| `DEFAULT_SUB_WEBVIEW_MANIFEST`                  | what a page gets with no manifest: no permissions, `clean`, any orientation                                  |
| `fetchMiniAppMeta`                              | a listed mini app's card values from the same tags, without loading the icon; see below                      |
| `fetchMiniAppIcon`                              | the icon's bytes once its type, weight, header size and origin pass; `null` when one fails                   |
| `miniAppCardOf`                                 | the card to draw from the registered name and address and whatever meta was kept, checked again              |
| `checkMiniAppIcon`, `readMiniAppIconHeader`     | an icon's format, weight and size against the card's limits; its size read from the PNG, JPEG or WebP header |

The desktop shell's sub window decides with its own set, in `src/desktop/`:

| Export                                       | Does                                                                                                                                                                                            |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DESKTOP_SUB_WEBVIEW_OPEN_SCOPE`             | `anyHttps`: what the desktop handshake tells the web it opens                                                                                                                                   |
| `checkDesktopSubWebViewOpen`                 | an open request to its tier, origin, title and params, or `INVALID` / `NOT_ALLOWED`                                                                                                             |
| `decideDesktopSubWebViewNavigation`          | `load` on the opened origin (in an `external` view, any plain https origin but `*.chatic.io` and `*.eureka.codes`), `external` (OS browser) for another https origin, `block` for anything else |
| `allowsSubWebViewFrame`                      | frames load `https`, `about`, `data` and `blob` only                                                                                                                                            |
| `acceptsSubWebViewMessage`                   | a message counts only from the main frame while it shows the opened origin                                                                                                                      |
| `readDesktopSubWebViewManifest`              | a version-1 manifest's `name` and `display`, `immersive` read as `clean`                                                                                                                        |
| `fetchesManifest`, `displayOf`, `barTitleOf` | an `external` site gets no manifest fetch, the bar always, and the host of its last committed page as the title                                                                                 |

These differ from the phone's rules on purpose and are not merged with them: the phone's navigation
also hands `http`, `mailto`, `tel`, `sms` and store links to the OS, and it reads the whole manifest
(permissions, runtime permissions, orientation) through `parseSubWebViewManifest`, while the desktop
window hands only other https and http origins to the browser and reads only the name and the display,
granting no permissions.

## The phone subpath

`@chatic/mini-app-host/mobile` holds what the phone app decides about the one view it shows and the
page's storage, with nothing of React Native in it: the app hands in a logger and each origin's file.

| Export                                   | Does                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `SubWebViewService(logger, nextViewId?)` | validates an open request, records the one view showing, reports `opened` and `closed` to its listeners |
| `SubWebViewStorage(file)`                | a page's JSON values in one file: 1 MB, 200-character keys, all-or-none writes, the usage count         |
| `subWebViewStorageId(origin)`            | the file id of an origin's storage, a hash of the origin                                                |
| `memoryStorageFile()`                    | a file in memory with the same shape, for tests                                                         |

How the phone uses them: [`apps/mobile/docs/webview/sub-webview.md`](../../../apps/mobile/docs/webview/sub-webview.md).

A manifest that cannot be read, or a fetch that is redirected off the page's origin, falls back to the
default and is logged with `warn`. A timeout or a network failure is transient: the store keeps the
manifest it had for that origin instead of dropping to the default.

## Meta tags

A page declares itself in the `<head>` of its built `index.html`, in the tags the dev tools write and check
(`@chatic/chatic-apps-devtools`, ADR-0433):

| Value       | Tag                                                                       | Checked before use                                           | Default            |
| ----------- | ------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------ |
| name        | `<meta name="application-name">`, else `<title>`                          | control characters removed, spaces folded, 1–100 long        | none (the shell's) |
| description | `<meta name="description">`                                               | the same, at most 500 long (`SUB_WEBVIEW_DESCRIPTION_LIMIT`) | none               |
| icon        | `<link rel="apple-touch-icon">`, else the `icon` with the largest `sizes` | resolved against the document; same origin only              | none               |
| permissions | `<meta name="chatic:permissions" content="share,userKey">`                | names the manifest knows; any other is dropped               | none               |
| display     | `<meta name="chatic:display">`                                            | `titled`, `clean` or `immersive`                             | `clean`            |
| orientation | `<meta name="chatic:orientation">`                                        | `any`, `portrait` or `landscape`                             | `any`              |

- Only tags written in the file count. The shell reads the text and runs none of it, so what is inside
  comments, `script`, `style`, `template` and `noscript` is skipped, and a tag a script adds is never seen.
  The whole document is downloaded, since React Native's `fetch` cannot stop part way, and only its first
  256 KiB is parsed.
- With any of the shell's own tags (`application-name` or one starting with `chatic:`) the tags are used and
  the manifest is not fetched, even when their values are all wrong. With none, the manifest is read as
  before. `<title>` and `description` alone do not count: every page has them.
- A value that fails its check is dropped and its default used; the others stay. The result says where it
  came from in `source` (`tags` or `manifest`).
- A redirect of `/index.html` off the page's origin is not read; the manifest is tried instead. The icon
  resolves against where the document was served from.
- The icon is only an address here. A card downloads it and checks its size and format first ([Mini app cards](#mini-app-cards)).
- `resolveSameOriginUrl` is written without `URL`, which React Native does not fully implement.

## Mini app cards

A tab that lists mini apps draws each as a card from the same tags. Nothing here is sent to a server; each
device reads the page and keeps what it read.

- **The document is the shell's** (`fetchMiniAppMeta`): `<origin>/index.html`, parsed by
  `parseSubWebViewMetaTags`, so the name (1–100), description (at most 500, dropped rather than cut),
  same-origin icon address and known permissions are the shells' rules (`subWebViewNameOf`,
  `subWebViewDescriptionOf`). A page with none of the shell's tags, a missing page and one redirected off its
  origin give no meta (`null`); a network failure, a timeout, a 5xx, a 408 or a 429 throws
  `MiniAppMetaUnreachable`, so the caller can keep what it had.
- **The icon is a second read** (`fetchMiniAppIcon`), made only for an address on the mini app's origin. The
  caller's `fetchIcon` is told the allowed types and the byte limit and stops before reading a body of
  another type or a declared length over the limit, and part way through a body that passes it. Nothing is
  decoded: the width and height come from the file's header (`readMiniAppIconHeader`), which must also agree
  with the served type.

    | Check  | Limit                                                    | Reason                  |
    | ------ | -------------------------------------------------------- | ----------------------- |
    | format | `image/png`, `image/webp`, `image/jpeg` (no SVG, no GIF) | `format`                |
    | weight | 1 byte to 256 KiB (`MINI_APP_ICON_BYTE_LIMIT`)           | `tooHeavy`              |
    | shape  | square                                                   | `notSquare`             |
    | size   | 64 to 1024 pixels a side                                 | `tooSmall` · `tooLarge` |
    | origin | still the mini app's origin after redirects              | (dropped)               |

    It hands back the checked bytes, so the card draws exactly the file that passed rather than asking for the
    address again.

- **`miniAppCardOf` checks again** whatever it is handed: name, description, icon origin and permissions.
  The icon file itself is checked each time it is read, kept meta or not. Without a usable name the card takes
  the registered one.

# @chatic/mini-app-host

**What a shell decides about a mini app page before it lets the page in**: whether a URL is a
reviewed page (`isAllowedSubWebViewUrl`, over `SUB_WEBVIEW_DOMAINS`), and what the page declares —
the meta tags of its built `/index.html` (`parseSubWebViewMetaTags`), or, for a page with none of them,
its manifest (`/.well-known/chatic-app.json`, `parseSubWebViewManifest`). `fetchSubWebViewManifest` reads
both in that order and `createSubWebViewManifestStore` caches the result per origin. The rules
underneath — trust tiers, data limits, display names — are
[`@chatic/mini-app-protocol`](../protocol/README.md)'s.

Tags: `layer:core-lib` · `platform:any` · `formfactor:any`. A core lib, not foundation: these are
the shell's own decisions built on the protocol, not wire vocabulary, and nothing below the apps
needs them. It touches no platform: the manifest fetch takes `fetch` and a logger as arguments, so
React Native, Electron's main process and Node can each pass their own. The phone's open view and a page's storage rules are in the `@chatic/mini-app-host/mobile` subpath
([below](#the-phone-subpath)); the React Native wiring — the MMKV file each origin's storage writes to, the
screens — stays in `apps/mobile`, which re-exports both entry points from `services`. The Electron wiring — the
window, its chrome, the IPC and the page's own bridge host — stays in `apps/desktop`
(`src/main/subWebView/`), whose main bundle aliases this package and the protocol by path.

| Export                                          | Does                                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `SUB_WEBVIEW_DOMAINS`, `isAllowedSubWebViewUrl` | the `reviewed` tier: one label under the pages' domains                                                  |
| `parseSubWebViewManifest`                       | a version-1 manifest to permissions, runtime permissions, display, orientation; anything else to `null`  |
| `parseSubWebViewMetaTags`                       | a page's meta tags to name, description, icon, permissions, display, orientation; `null` without them    |
| `readSubWebViewMetaTags`                        | the `<title>`, `<meta name>` and icon `<link>` tags written in a document, never what a script adds      |
| `resolveSameOriginUrl`                          | an icon `href` resolved against the document, or `null` when it leaves the page's origin                 |
| `fetchSubWebViewManifest`                       | reads the tags, then the manifest without them, within one 3-second limit, on the page's own origin only |
| `createSubWebViewManifestStore`                 | one fetch per origin at a time; keeps the last good manifest, refreshes it behind each later read        |
| `DEFAULT_SUB_WEBVIEW_MANIFEST`                  | what a page gets with no manifest: no permissions, `clean`, any orientation                              |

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
- The icon is only an address here. Nothing downloads it.
- `resolveSameOriginUrl` is written without `URL`, which React Native does not fully implement.

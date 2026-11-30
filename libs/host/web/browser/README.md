# @chatic/host-web-browser

**The host ports as a plain browser tab does them.** A page with no shell around it opens links in a new
tab, copies with the Clipboard API, uploads with its own PUT and prepares images on a canvas; every
member that needs a shell is `null`. This is the browser member of the `host/web` family
([ADR-0375](../../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md));
the contract is `HostPorts` from [`@chatic/ports`](../../../contracts/ports/README.md).

Tags: `layer:adapter` · `platform:web` · `formfactor:any`.

| Export               | Port          | In a browser                                                                                     |
| -------------------- | ------------- | ------------------------------------------------------------------------------------------------ |
| `browserAppShell`    | `appShell`    | `ownsWindow` and `reportsKeyboardHeight` are `false`; every capability `null`                    |
| `browserDiagnostics` | `diagnostics` | `entry: 'browser'`; debug switch, boot metrics and pending reports `null`                        |
| `browserFiles(put)`  | `files`       | `put` is the PUT the app hands in; `transfers` `null`                                            |
| `browserLinks`       | `links`       | `pageLinks` (`window.open`, the Clipboard API); share sheet, contacts, SMS, sub web view `null`  |
| `browserMedia`       | `media`       | picker, photo library, video converter and camera permission `null`; `images` is `browserImages` |
| `browserPush`        | `push`        | every member `null`                                                                              |
| `browserSignIn`      | `signIn`      | `sessionScope: 'tab'`, requests pairing, no provider sign-in or relay OAuth                      |

Each takes the choice the runtime made (`base`: `kind`, and `os` for `appShell` and `signIn`) and returns
the whole port, which is the `browser` half of runtime-hybrid-web's `ShellOrBrowserImplementations`:

```ts
import { browserLinks } from '@chatic/host-web-browser';
import { mobileShellLinks } from '@chatic/host-web-mobile-shell';
import { linksAdapters } from '@chatic/runtime-hybrid-web';

export const {
    host: linksHost,
    shell: linksShell,
    browser: linksBrowser,
} = linksAdapters({
    shell: mobileShellLinks({ bridge: webClient, subWebViewOpenScope }),
    browser: browserLinks,
});
```

Checkout is not here: a browser's checkout is the website's (`checkout/web`, still the app's own
`webCheckout`).

## Images — `media.images`

`browserImages` is the `media` port's `images` capability: `prepareImage(file, request)` and
`videoPoster(file)`, drawn on the page's canvas. The same functions, and the parts under them, are exported
by name (`prepareImage`, `prepareChatAttachment`, `makeVideoPoster`, the policies `AVATAR_IMAGE`,
`REPORT_PHOTO`, `CHAT_ATTACHMENT`, the profiles, `decodeImage`, `compressToBlob`, `toUploadFile`, …), and
pages import them from here.
The request and result types (`ImageRequest`, `ImageResult`, `CompressProfile`) are `@chatic/ports`'s, with
`File` as the file type.

### Uploading a picture

One function, `prepareImage`, and the **destination** picks the policy — because the two upload paths have
opposite constraints, and leaving that to each caller is how one of them ends up sending an uncompressed
base64 blob.

```ts
await prepareImage(file, AVATAR_IMAGE); // avatar — square crop, base64
await prepareImage(file, REPORT_PHOTO); // feedback screenshot — whole frame, tighter budget
await prepareChatAttachment(file); // chat photo — CHAT_ATTACHMENT, but a GIF goes without a thumbnail
```

- The destinations are **named policies** rather than options spelled out per call site, because the
  avatar one used to be written at seven of them. A one-off variation spreads and overrides
  (`{ ...AVATAR_IMAGE, maxEdge: 64 }`). The parts underneath — `decodeImage`, `compressToBlob`,
  `toUploadFile` — are exported too, but composing them by hand means taking on the pairing `prepareImage`
  enforces.
- `'inline'` is a base64 data URL for a record field or an inline payload, and it is **always compressed**:
  base64 costs about four bytes per three, so the encoded size is the budget. It rejects on failure, because
  its caller has nothing to store instead.
- `'storage'` is bytes PUT to object storage, and **the original goes up at full size**. "The original"
  means _not resized_, not _not touched_: HEIC is still converted to JPEG and renamed, because the endpoint
  takes no HEIC and answers it with a 415. An animated GIF is never redrawn, and a chat photo of one gets no
  thumbnail, because a canvas thumbnail keeps only the first frame and the room would draw that still as the
  tile.
- Picking the wrong `fit` loses data: `'cover'` center-crops to a square, for avatars, and `'contain'` keeps
  the whole frame and never upscales.
- **EXIF orientation is decided once, in `decodeImage`, by reading through an `<img>`.** A source the
  browser cannot read (HEIC outside Safari) gives `null`, not a rejection.
- **A video poster is held to the server's thumbnail ceiling** (200,000 bytes). `makeVideoPoster` seeks with
  the `#t=0.5` URL fragment, because setting `currentTime` on a paused element never completes on iOS
  WebKit, waits `settleMs` after the frame is reported ready, because Android's WebView reports `seeked`
  before the frame is readable, retries once on a blank frame, and gives up with `null` rather than blocking
  an upload.

## Store links

`STORE_URLS` (the App Store and Google Play listings of the phone app) and `getStoreUrl(platform)`, which
returns the listing for `'ios'` or `'android'` and `undefined` for anything else. desktop-web points users to
the phone app with them, and the phone shell's update prompt opens them: `apps/mobile` and
`@chatic/host-mobile` import them from here with a boundary exception, since this package is `platform:web`,
until the store links move to a platform-free host links package.

## Rules

- **No runtime, no bridge.** The package imports `@chatic/ports` types and nothing else from the
  workspace, so `@chatic/runtime-web` can re-export `pageLinks` from it, and the phone shell can take its store
  links, without pulling either the runtime or the shell bridge into what imports them.
- **A shell's page is also a browser.** `@chatic/host-web-mobile-shell` gives its `media` the same
  `browserImages`: inside the phone app the page still prepares its images itself.

# ADR-0433: The mini-app dev tools make and check meta tags

> Status: Accepted · Decided: 2026-12-17 · Implemented: `feat/mini-app-meta-tags`
> · Scope: `libs/mini-app/devtools` (`init`, `templates/`, `check`, `verify`, `bundle`)
> · Amends: "the assistant edits the manifest" of
> [ADR-0402](./0402-the-mini-app-dev-tools-make-the-starting-project.md)

## Context

A page declares its name, permissions, display and orientation in `.well-known/chatic-app.json`, one file
at the root of its origin. A self-deployed cloud serves many mini-apps from one domain, each in its own
folder, so one file at the root cannot describe each of them. The page's details move to meta tags in its
built `index.html`, a file every page has in its own folder: `application-name` (else `<title>`),
`description`, `apple-touch-icon` and `icon`, and `chatic:permissions`, `chatic:display` and
`chatic:orientation` for what HTML has no tag for. Only tags written in the file count, because the app
reads the file and runs none of the page. The manifest is read only when a page has none of the tags,
until pages made before them are gone. The app does not read the tags yet; that change is separate.

## Decision

**`init` writes the meta tags and no manifest; `check` and `verify` read the tags of the built
`index.html`; `bundle` requires `index.html` alone.**

- **`init` fills every tag.** The name in `<title>` and `application-name`, a placeholder description in
  the author's language, a 180×180 PNG icon linked as both `icon` and `apple-touch-icon`, the
  permissions (empty by default), `clean` and `portrait`. `portrait` is written although the app's
  default is `any`, so a new project keeps the orientation `init` gave before, and the author sees where to
  change it.
- **The templates build with `base: './'`.** The icon, scripts and styles resolve from the page's own
  folder, which a page served under a sub-folder needs.
- **The checker reads only the built file, as the app does.** With any of the app's own tags
  (`application-name` or a `chatic:` one) it reads the tags; with none, the manifest; unbuilt, nothing.
  New `meta/…` rules hold the name, the description, the icon and that its file is in the build, the
  permissions tag, the known values, and permissions against the calls the code makes. `meta/script-only`
  catches code that adds one of the tags instead of writing it in `index.html`.
- **Findings get a severity.** A page with only a manifest, and a manifest beside the tags, are
  warnings: said in `verify` with `!`, and they do not fail it. `ok` means no error.
- **The scenarios take the permissions and the display from the same source**, so a page is tried as the
  app will open it.

## Alternatives

- **Keep the manifest as the source and add tags beside it.** Rejected: two places to keep in step, and
  the manifest cannot describe pages that share an origin.
- **Read the tags from the source `index.html`.** Rejected: the app gets the built file, and a build can
  rewrite or drop what the source has.
- **Fail a page that has only a manifest.** Rejected: pages made before the tags would stop passing
  before the app reads tags at all.
- **Leave `base` for the self-deploy work.** Rejected: the icon is a relative path from today, and a page
  built for `/` resolves it against the wrong folder once served under a sub-folder.

## Consequences

- A project `init` makes now has no manifest. Until the app reads the tags, such a page opens in the app
  without its permissions; the app change has to ship before these projects are handed over.
- The SDK's guide, `AGENTS.md` and skill still teach the manifest, and `init` copies them into the
  project; they change separately.
- Scripts that read `CheckResult.ok` keep passing on warnings; a finding's `severity` tells them apart.

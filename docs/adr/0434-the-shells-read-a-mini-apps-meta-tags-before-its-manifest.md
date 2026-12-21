# ADR-0434: The shells read a mini-app's meta tags before its manifest

> Status: Accepted · Decided: 2026-12-17 · Implemented: `feat/mini-app-host-meta-tags`
> · Scope: `libs/mini-app/host` (`parseSubWebViewMetaTags`, `fetchSubWebViewManifest`), the desktop
> Studio's sub view (`apps/desktop-studio/src-tauri/src/handlers/subview.rs`)
> · Follows: [ADR-0433](./0433-the-mini-app-dev-tools-make-and-check-meta-tags.md)

## Context

Since ADR-0433 the dev tools write a page's name, description, icon, permissions, display and orientation
as meta tags in its built `index.html` and no longer write `.well-known/chatic-app.json`. The shells still
read only the manifest, so a page made by the dev tools now opens with no permissions, the default display
and the shell's own title. The tags come from a page the shell does not control, and some of them (the
name, the description, the icon) will be shown to people, so they are checked before use.

## Decision

**Before a page opens, the shell reads the meta tags of `<origin>/index.html`; it reads the manifest only
when that document has none of the shell's own tags.**

- **Same rules as the dev tools.** The tags, their values and the rule for falling back to the manifest
  are the ones `check` and `verify` hold (ADR-0433). Any `application-name` or `chatic:` tag means the page
  uses tags; `<title>` and `description` alone do not, since every page has them.
- **Only written tags count.** The shell reads the document as text and runs none of it. Comments,
  scripts, styles, templates and `noscript` are skipped, so a tag a script adds is never seen. Only the
  first 256 KiB is parsed. The desktop Studio stops downloading there; the phone downloads the whole
  document first, since React Native's `fetch` cannot stop part way, and the 3-second limit bounds it.
- **Each value is checked and dropped on its own.** The name is at most 100 characters after control
  characters are removed and spaces folded; the description at most 500; the icon resolves against the
  document and must stay on the page's origin; permissions, display and orientation take only the values
  the manifest already allows. A value that fails is dropped and its default used. The manifest is not
  read as a fallback for a page that has tags, even when every value fails.
- **One time limit covers both reads** (3 seconds), and a network failure keeps the last answer, as for the
  manifest alone. A document redirected off the origin is not read.
- **The phone and the desktop Studio read the same tags.** `@chatic/mini-app-host` does it for the phone;
  the desktop Studio turns the tags into the manifest shape its policy already reads (name, display,
  `userKey`), so its policy code is unchanged.

## Alternatives

- **Read the manifest first and the tags only without it.** Rejected: a page that moved to tags and kept
  an old manifest would show the old values.
- **Fall back to the manifest when the tags' values are wrong.** Rejected: the page chose tags; mixing two
  sources makes the result depend on which value failed.
- **Cut a long description instead of dropping it.** Rejected for now: a cut description can say something
  the author did not write. A card can still shorten what it shows.
- **Parse the document with a DOM.** Rejected: React Native has none, and a DOM would run nothing the text
  scan does not already skip.

## Consequences

- A page made by the dev tools opens with its permissions, display and orientation. This change has to ship
  in the same release as, or before, the dev tools change of ADR-0433.
- Every open of a reviewed page now makes one more request (`/index.html`), and two for a page with only a
  manifest. Both share the 3-second limit.
- A page is read at its origin root. A page served from a sub-folder of a shared origin is read from the
  root document until the shell passes the page's own address.
- The Electron desktop window (`apps/desktop`) still reads only the manifest.
- The description and the icon address are read but not shown yet; the card that shows them comes next.

# Search and answer engines

What a crawler, an answer engine or a language model reads from this site, and where each part comes from.

## Prerendered pages

The site is a client-rendered SPA, so the HTML that S3 serves holds no text until the bundle runs. After
`vite build`, [`prerender/prerender.mjs`](../../prerender/prerender.mjs) serves `dist/apps/landing`,
opens each page in [`prerender/pages.mjs`](../../prerender/pages.mjs) in headless Chromium and writes the
rendered document back as HTML, with that page's title, description, canonical URL, hreflang links,
Open Graph tags and JSON-LD in the head. `yarn landing:build:dev` and `yarn landing:build:prod` run it, so
the deploy workflows install Chromium for this project.

| Path                                                | File in `dist`                  | S3 key               |
| --------------------------------------------------- | ------------------------------- | -------------------- |
| `/`                                                 | `index.html`                    | `index.html`         |
| `/ko`                                               | `ko/index.html`                 | `ko`                 |
| `/policy/terms`, `/policy/privacy`, `/policy/child` | `policy/<name>/index.html`      | `policy/<name>`      |
| `/subscription/plans`                               | `subscription/plans/index.html` | `subscription/plans` |

`scripts/deploy-landing.sh` uploads each nested `index.html` under the extensionless key, so the S3 origin
answers `/ko` with that file.

## Unknown paths answer 404

[`infra/viewer-request.js`](../../infra/viewer-request.js) is a CloudFront Function (viewer request) on the
app and app-dev distributions. A prerendered page and a file with a known extension pass through; a path
under an app route (`/s`, `/i`, `/apps`, `/policy`, `/subscription`) is served `shell.html`, the
unrendered build output, so it carries no home-page text; anything else is rewritten to a key that does not
exist. The distribution maps S3's 403 and 404 to `/shell.html` with status 404, and the router's catch-all
then sends the reader to `/`. Before this every path answered 200 with the home page, which search consoles
report as soft 404s. A trailing slash is dropped before matching, so `/ko/` is `/ko`.

The file is pasted into the CloudFront console as it is (function `chatic-app-viewer-request`), and
`infra/viewer-request.test.mjs` runs that same text. A new route prefix or prerendered page goes into its
lists in the same change, or it answers 404. The block kit builder has its own copy with one page.

A page dropped from `PAGES` keeps its S3 key until someone deletes it: the deploy copies, it never prunes.

`/policy/refund` is not prerendered: it is a placeholder until the policy text is final.

## The document after the bundle loads

`createRoot` replaces the prerendered markup on load. The page carries `data-prerendered` with its own path,
and an inline script in `index.html` hides `#root` (`prerender-stale`) when the address or the reader's
language does not match it — a prerendered page served under another address, or an English home page opening for
a Korean reader — so the wrong text never flashes. It ranks `navigator.languages` the way i18next does: an
exact `ko` or `en` first, then the first one whose base matches. `main.tsx` removes the class two frames
after the first render, and the inline script removes it after ten seconds if the bundle never runs.

## Language addresses

`/` is English and the default, `/ko` is Korean, and each lists the other as an hreflang alternate. The
i18n detector reads the path first, then the stored choice, then the browser. Opening `/ko` does not
store Korean as the reader's choice, so a later visit to `/` or a policy page is not switched by it; the
header's language button stores the choice and moves between the two addresses on the home page.

## One source for visible text and structured data

The FAQ section and the `FAQPage` JSON-LD both come from `faq.items` in the locale files, and the home
titles and descriptions from `meta`. The answers repeat only what the page's own cards say (the free plan,
the Pro Plan's 7-day trial, 100 members, 5 clouds and 5 places), because the tests can hold the structured
data to the page but not the page to the product. The `Organization` is declared once, on chatic.io, as
`https://chatic.io/#organization`; this site names it by that `@id`. `prerender/pages.test.mjs` fails when the structured data says
anything the page does not, a title passes 60 characters or a description 160.

## Crawler files

`robots.txt` and `sitemap.xml` are written by the prerender, not kept in `public/`. The production
`robots.txt` keeps invite links (`/s/`, `/i`), in-app links (`/apps/`) and the account surface
(`/subscription/`, except `/plans`) out of the index and names the sitemap. Sitemap `lastmod` is the date
of the last commit to the files a page is built from. `public/llms.txt` is a plain summary for language
models.

A dev build (`--stage dev`, `app-dev.chatic.io`) gets `noindex, nofollow` in every page and a `robots.txt`
with no sitemap, through `scripts/noindex-dev-build.mjs`; the block kit builder's dev build uses the same
script.

# Onboarding

What a fresh checkout needs before anything builds or runs — env files, Firebase config, and the
release/signing credentials most local dev never touches. Prerequisites (Node, Yarn, Xcode,
Android Studio, CocoaPods, Ruby) and install steps are in [README.md](./README.md#getting-started);
this file starts where that leaves off.

## First run

```bash
yarn local
```

It starts the web inside the virtual mobile shell — the app as a phone shows it, in one browser tab,
with no simulator or mobile toolchain — and serves it at `http://localhost:5007/__shell/` (prod, on request: `:5017`); open that
in your browser once both servers say they are ready. Before it starts anything it checks what it
needs and, if something is missing, names it and how to get it, then stops.

Beyond `apps/web/.env` (copied from its template below) it needs two files that have no template,
because they carry real endpoints — download them from the team secrets repository
([below](#env-and-firebase-files--the-team-secrets-repository)):

- `apps/web/.env.dev` — the web's dev backend (`apps/web/.env.prod` for `yarn local --env prod`);
- `apps/mobile/.env.dev` — for the Google sign-in client, `VITE_GOOGLE_WEB_CLIENT_ID`
  (`apps/mobile/.env.prod` for `--env prod`).

The other ways to run — the web alone, the simulator — are `yarn local --mode web` and
`yarn local --mode native` (`--platform android` for the emulator); see
[apps/shell-adapter/README.md](./apps/shell-adapter/README.md).

## Env and Firebase files — the team secrets repository

The env and Firebase files that are not in git — every app's `.env` / `.env.dev` / `.env.prod`
(web, mobile, desktop-web), the shared backend files at the root (below) and the mobile Firebase config
(`GoogleService-Info-{Dev,Prod}.plist`, `google-services.json`) — are kept in the team's private
secrets repository, **at the same paths as in this repo**. Clone it next to this checkout, then
copy or link each file to the same path here; `git pull` there picks up changed values. If you
cannot open it, ask a repository admin for read access. Values change there, by pull request —
not by passing files around.

A new `git worktree` starts without any of them. `yarn worktree:setup`, run inside it, gives it the main
checkout's files at the same paths — a link where the main checkout has a link, a copy where it has a
file, nothing overwritten — then checks `node_modules` against `yarn.lock` (installing when
`NODE_AUTH_TOKEN` is set), compares the links in its own `node_modules` with the root `workspaces` — it
links a missing package, repoints a wrong link, removes a broken one and stops on a real folder in a link's
place, so a worktree made before an install in the main checkout gets the newer packages — and runs
`nx sync`. It prints paths only, never values; `--dry-run` shows the plan without writing.

A worktree costs the machine little only if it shares what the main checkout already has. `yarn worktree:setup`
therefore clones the main checkout's `node_modules` as an APFS copy-on-write copy before it checks `yarn.lock`, so
only the packages that differ take new space, and writes `NX_DAEMON=false` to the worktree's `.env.local` so every
worktree does not keep its own Nx daemon. It also gives the worktree its own `.watchmanconfig`; without one,
Watchman roots the worktree's watch at the main checkout, whose ignore of `.claude` hides the worktree's files.
`yarn worktree:setup --all` applies both to every existing worktree, and a SessionStart hook applies both to a
worktree whose session starts without setup having run. `yarn worktree:gc` lists the worktrees whose pull request merged or closed;
it keeps any with uncommitted changes or commits no remote has, and removes only with `--apply`. Rust builds of
desktop-studio share the main checkout's `apps/desktop-studio/target`, and native and Rust builds wait for one of
three machine-wide slots (`DOU_HEAVY_SLOTS`, `0` turns the queue off). `yarn harness:footprint` measures the result.
See ADR-0445.

The backend's addresses — the endpoints, the project, the stage — are one fact per stage, so web
and desktop-web take them from shared files at the repository root rather than from a copy
each:

| Root file        | What reads it                                                   |
| ---------------- | --------------------------------------------------------------- |
| `.env.dev`       | `nx build --configuration=dev` of an app; `yarn local` on dev   |
| `.env.prod`      | `nx build --configuration=prod` of an app; `yarn local` on prod |
| `.env.serve`     | `nx serve` of an app — the backend your dev servers talk to     |
| `.env.localhost` | `yarn local --env localhost`                                    |

An app's own files hold only what is that app's. Nx loads an app's files first and the root's after,
and the first file to set a key keeps it — so a backend key left in an app's file, its `.env`
included, wins over the shared one in every stage. The phone app keeps a full copy: React Native's
config plugin reads one file. The deploy writes each app's complete env from the repository's secrets and does not read these files; `scripts/finish-deploy-env.js` stops a
deploy whose file lacks a backend key the app carries. Why it is arranged this way: ADR-0361.

`yarn check:env` checks what each build actually reads: every backend key an app carries is set,
`VITE_ENV` names the stage, apps deployed from the same secrets (and the phone app that hosts the web)
read the same values, and no app's `.env` overrides the shared file. It notes a key an app's own stage
file still holds beside the shared one, and says which backend each app's dev server talks to. It
prints no values. The keys and groups are in `scripts/env-keys.js`; run it with `--dir <path>` against
the secrets repository itself.

Release and signing credentials are not in it (see
[Optional — release and signing credentials](#optional--release-and-signing-credentials-not-needed-for-local-dev)).
Contributors outside the team create their own from the `.example` templates below.

## Required for local dev

Copy the example environment files and fill in your values:

```bash
# Web
cp apps/web/.env.example apps/web/.env

# Mobile — the LOCAL env (see the mobile section below for .env.dev / .env.prod)
cp apps/mobile/.env.example apps/mobile/.env
```

`apps/desktop` needs no copy step — its `.env.dev` / `.env.production` are already committed (no
secrets in them; CI injects real FCM values). Only for local push testing, add a gitignored
`apps/desktop/.env.dev.local` with real values, following `apps/desktop/.env.example`.

> [!WARNING]
> Environment files (`.env`) must exist before building. The app will not start without them.

> [!IMPORTANT]
> **Migrating an existing mobile checkout.** `apps/mobile/.env` used to be the dev env on iOS; it is
> now the LOCAL env on both platforms, and dev/prod builds read `.env.dev` / `.env.prod`. Move your
> current dev values to `apps/mobile/.env.dev`, then recreate `.env` from `.env.example`. Android is
> unaffected — it already read `.env.dev` / `.env.prod`.

## Mobile-only checklist

- **`.env` / `.env.dev` / `.env.prod`** — `.env.example` is the public template for the LOCAL env
  only. `.env.dev` and `.env.prod` carry real backend endpoints and aren't covered by a template;
  download them from the team secrets repository
  ([above](#env-and-firebase-files--the-team-secrets-repository)). See
  [apps/mobile/docs/release/local-run.md](apps/mobile/docs/release/local-run.md).
- **Firebase config (push notifications)** — team members download these from the same secrets
  repository; without it, create them from the templates:

    ```bash
    # iOS — copy and fill with your Firebase config
    cp apps/mobile/ios/Firebase/GoogleService-Info.plist.example \
       apps/mobile/ios/Firebase/GoogleService-Info-Dev.plist

    # Android — copy and fill with your Firebase config
    cp apps/mobile/android/app/src/google-services.json.example \
       apps/mobile/android/app/src/dev/google-services.json
    ```

- **`debug.keystore`** — already checked into the repo (`apps/mobile/android/app/debug.keystore`).
  Nothing to do for local dev/debug builds.

## Optional — release and signing credentials (not needed for local dev)

Only required when producing a signed release build, and normally handled by CI, not a local
checkout:

- **Android release keystore** — `chatic-dou.keystore` plus `ANDROID_KEYSTORE_PASSWORD` /
  `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD` (marked "release builds only" at the bottom of
  `apps/mobile/.env.example`). Generate your own; never reuse someone else's release key.
- **iOS / desktop notarization — App Store Connect API key (`.p8`)** — used by
  `apps/mobile/fastlane/Fastfile` (TestFlight upload) and by
  `apps/desktop/.env.signing.example` (macOS notarization). Keep the `.p8` file itself **outside**
  the repo; both consumers only need a path to it.
- **Desktop code signing** — copy `apps/desktop/.env.signing.example` to `apps/desktop/.env.signing`
  (gitignored) for `yarn desktop:package:mac:prod:signed`.

None of these release/signing credentials are committed — `.gitignore` excludes every real
`.env*` (aside from desktop's non-secret `.env.dev`/`.env.production`), every
`GoogleService-Info-{Dev,Prod}.plist`, `google-services.json`, `*.keystore` (except
`debug.keystore`), and `*.p8`. Only the `.example` templates are tracked.

## Not needed for local dev — deployed infra, not app config

[`docs/infra/`](./docs/infra/) holds config/code that deploys outside the Nx workspace, to Firebase
rather than to an app or a lib. [`docs/infra/deep-linking/`](./docs/infra/deep-linking/README.md)
is the current example: the Firestore rules, indexes, and cleanup functions behind the deferred
deep-link flow. Deep links and universal links themselves work locally with no setup from this
folder — it only matters to whoever deploys or changes that backend.

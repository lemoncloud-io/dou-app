# Deploy

Builds and uploads the mobile app (iOS/Android × dev/prod, four store apps total) to the stores.
Builds and uploads run only on the deploying person's Mac, through `yarn mobile:release`
([Release](#release)); there is no GitHub Actions build or upload. After a tag is pushed, the run
dispatches the finish workflow, which writes the GitHub release, posts the DoU card and comments on
the pull requests. Only the upload is automated — submitting for review or releasing
is a human decision made in App Store Connect / Play Console.

## Targets

| App          | Identifier          | Channel              |
| ------------ | ------------------- | -------------------- |
| iOS dev      | `io.chatic.dou.dev` | TestFlight (dev app) |
| iOS prod     | `io.chatic.dou`     | TestFlight           |
| Android dev  | `io.chatic.dou.dev` | Play closed testing  |
| Android prod | `io.chatic.dou`     | Play internal track  |

## One-time setup

1. **Install fastlane** — `brew install fastlane` (Homebrew's fastlane bundles its own Ruby, so the
   system Ruby version does not matter).
2. **Place credentials** in `apps/mobile/fastlane/` (both `.p8` and `.json` are gitignored there, so
   nothing is committed). The team secrets repository holds all of them at these paths ([Keys](#keys)):
    - an App Store Connect API key: the `.p8` file, its Key ID and Issuer ID
    - **two** Play Console service-account JSON files — Android dev and prod live in different Google
      Cloud accounts, so both `PLAY_JSON_KEY_PATH` and `PLAY_JSON_KEY_PATH_DEV` are needed
    - the Android release keystore (`chatic-dou.keystore`) and its password
3. **Write `.env`** — copy `apps/mobile/fastlane/.env.example` to `.env` and fill it in.
    - A key-file path that is just a filename resolves against `fastlane/`; absolute paths and `~`
      also work.
    - Set the `*_DEV` variables only when the dev app uses a separate Apple account — left empty, dev
      deploys fall back to the shared values.
    - Adjust `PLAY_TRACK_DEV` if the Play closed-testing track is not named `alpha` in the console.
4. **Give the app's env files the runtime's service settings** (from 0.32.0). The app can hold the
   session itself ([runtime](../runtime/README.md)), and its runtime reads the same services the web
   build of that stage does: `VITE_PROJECT`, `VITE_HOST`, `VITE_OAUTH_ENDPOINT`,
   `VITE_SOCIAL_OAUTH_ENDPOINT`, `VITE_BACKEND_ENDPOINT`, `VITE_DOU_ENDPOINT` and `VITE_WS_ENDPOINT`,
   copied from `apps/web/.env.dev` into `apps/mobile/.env.dev` and from `apps/web/.env.prod` into
   `apps/mobile/.env.prod`. A build without them still works: the runtime cannot start, every launch
   stays the page's, and the debug overlay's Session owner screen shows **This page** as the page's own
   session even after the switch. A dev build needs them most: it starts every install nobody switched
   on the runtime ([runtime](../runtime/README.md#who-owns-the-session)), so a dev build without them
   tries the runtime on every launch and falls back to the page each time.

## Release

There is no version-bump pull request and no release pull request: the version comes from tags and is
never committed. Every upload leaves a `mobile-v<version>-<build>` tag, a GitHub release, a DoU channel
card and a comment on every pull request the build includes.

```bash
# What the next build would be: base version, proposed bump and why, build number, team notes
yarn mobile:release plan
yarn mobile:release plan --json      # the same, as a script reads it

# Upload to the dev apps from develop. Store notes are required: English, at most 500 characters.
yarn mobile:release dev android --notes "Fixes the chat image upload on Android." --dry-run
yarn mobile:release dev all --notes-file store-notes.txt

# Upload the platforms a tag is missing, at that tag's version and build number
git switch --detach mobile-v0.33.0-100
yarn mobile:release dev --tag mobile-v0.33.0-100

# Re-run only the finish step (release, card, PR comments) for a tag already pushed
yarn mobile:release finish mobile-v0.33.0-100

# Tags and the latest runs of the finish workflow
yarn mobile:release status
```

`dev` runs these steps and stops at the first failure:

1. **Preflight.** On `develop`, a clean tree, `HEAD` equal to `origin/develop`, the deploy keys this run
   needs ([Keys](#keys)), fastlane installed and store notes of 1–500 characters. `--dry-run` prints every check, the plan and the commands below, then stops before it
   reads the stores or uploads anything.
2. **Store build numbers.** `fastlane <platform> latest_build env:dev` reads the latest build number of
   each platform's dev app. A store that cannot be read stops the run.
3. **Plan.** Version, build number and team notes ([Version and build number](#version-and-build-number)).
   `--bump` and `--version` override the proposal, `--build` the build number, and `--team-notes-file`
   the generated notes. A computed tag that already exists stops the run.
4. **Upload.** `scripts/deploy-mobile.sh <platform> dev -m <store notes>` for iOS, then Android, with
   `VERSION_NAME` and `BUILD_NUMBER` set. A failed platform stops the next one. iOS runs inside the
   [iOS Pods guard](#ios-pods-guard).
5. **Tag.** When at least one platform reached the store, an annotated `mobile-v<version>-<build>` tag
   on the built commit, pushed to `origin`. Its message records the environment, the result of each
   platform and the store notes.
6. **Finish.** `gh workflow run mobile-release-finish.yml -f tag=<tag>` ([GitHub release](#github-release)).
   The channel's webhook secrets live only in GitHub, so the card is posted from there.

### Prod

A prod upload ships a build that already reached the dev app: it takes that build's tag and never
computes a version or build number of its own.

```bash
git switch --detach mobile-v0.33.0-121
yarn mobile:release plan --env prod --tag mobile-v0.33.0-121   # what ships since the last prod release
yarn mobile:release prod all --tag mobile-v0.33.0-121 --notes-file prod-notes.txt --dry-run
yarn mobile:release prod all --tag mobile-v0.33.0-121 --notes-file prod-notes.txt
```

Prod store notes are written anew for the prod range and confirmed before the run. A prod release
carries every dev build since the last prod release, so the dev tag's notes cover only part of it;
`plan --env prod --tag <tag>` lists those pull requests and their team notes. `prod` without
`--notes`/`--notes-file` stops; the dev notes are never used as a default.

1. **Dev record.** The tag must be a dev build tag whose GitHub release has a dev row, and every
   platform asked for must have reached the dev app at that tag. Anything else is refused.
2. **Preflight.** `HEAD` at the tag's commit, a clean tree, the prod keys, fastlane.
3. **Release branch.** `release/mobile-<major>.<minor>` for the tag's version. If it exists, the tag's
   commit must be on it, or the run stops. If not, it is created at the tag's commit after the upload.
4. **Prod store floor.** The latest build of each prod store app is read; unless every one is below the
   tag's build number, the run stops. A dry run does not read the stores.
5. **Upload** with the tag's `VERSION_NAME` and `BUILD_NUMBER`, iOS first (inside the
   [iOS Pods guard](#ios-pods-guard)), recording each result.
   Platforms the release already shows as shipped to prod are skipped, so running `prod` again uploads
   only what is missing and merges the results.
6. **Finish** with `env=prod`: the release turns from pre-release into a full release, still with
   `--latest=false`; its table gains a prod row and the body a "Prod store notes" section; each pull
   request in the prod range gets "Shipped in prod …".

`--submit` is refused: store review submission comes with store automation,
after the App Store and Play release settings change.

### iOS Pods guard

`pod install` writes this Mac's hermes-engine checksum into `Podfile.lock` and can reorder
`project.pbxproj`, so a fresh clone is dirty after it, and the committed `Podfile.lock` makes Xcode's
"Check Pods Manifest.lock" phase refuse the build. The checksum depends on the machine, so committing
it does not help. Both `dev` and `prod` therefore wrap the iOS upload, after the clean-tree preflight,
the way `yarn mobile:verify` wraps its build ([device-verify.md](./device-verify.md#the-tree-is-left-as-found)):

1. Snapshot the bytes of `Podfile.lock` and `project.pbxproj`.
2. Run `pod install` with `LANG`/`LC_ALL=en_US.UTF-8` when `Pods/` is missing or `Podfile`,
   `Podfile.lock` or `yarn.lock` changed since the last install in this clone. Otherwise copy
   `Pods/Manifest.lock` over `Podfile.lock` for the build. The upload runs with the same locale.
3. When the upload ends (success, failure, or SIGINT/SIGTERM), write both files back to their
   snapshotted bytes, and print anything else that appeared in the tree without touching it.

The tag still points at the committed `HEAD`. A failed `pod install` counts as a failed iOS upload and
stops the run; its output is in `release-pod-install.log` under this clone's `mobile:verify` state
folder, whose path the error prints. `--dry-run` prints this step and installs nothing.

### Hotfix

1. Merge the fix into `develop`.
2. Cherry-pick it onto `release/mobile-<major>.<minor>` by hand and push the branch.
3. On that branch, `yarn mobile:release dev`: a release-branch build is always a patch of the last
   `mobile-v<major>.<minor>.*` tag on the branch (`--bump` other than `patch` and `--version` are
   refused). The dev app runs the release branch's code until the next `develop` build, and the
   channel card says so.
4. After checking it in the dev app, run `prod` with that build's tag.

Each platform ends with one of these results, recorded in the tag message and the release:

| Result       | Meaning                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| `uploaded`   | the lane exited 0                                                                             |
| `incomplete` | the lane failed, but the store's latest build is this build: the binary is there, check notes |
| `failed`     | the lane failed and the build is not in the store                                             |
| `skipped`    | an earlier platform failed, so this one was not tried                                         |

`uploaded` and `incomplete` both hold the build number, so either gets the build tagged. The iOS lane
waits for TestFlight processing before it sets the notes; a failure in that wait is `incomplete`, and
"What to Test" may need setting by hand. To upload a `failed` or `skipped` platform later, check out the
tag and run `dev --tag <tag>`: it builds that commit at the tag's version and build number, uploads only
the platforms the tag lacks, and runs the finish step with the merged results. The tag is never moved;
the release table is what changes.

Two people running `dev` at the same time could take the same build number; the store rejects the
later upload, and running it again takes the next number. `dev` fetches the `mobile-v*` tags again before each upload and before tagging. If a tag at or
above its build number appeared, it stops without tagging and says which platforms it uploaded. The
number is not reused — the other run's tag holds it, and the next run reads the store — but that upload
has no release of its own; add a line about it to the other tag's GitHub release.

### Keys

The local path reads these files in the working tree. They are gitignored; get them from the team
secrets repository, which keeps them at the same paths. A run checks only the files it needs:

| Run                     | Files                                                           |
| ----------------------- | --------------------------------------------------------------- |
| iOS upload, dev or prod | `.env`, `AuthKey_*.p8`                                          |
| Android upload, dev     | `.env`, `play-service-account-dev.json`, `chatic-dou.keystore`  |
| Android upload, prod    | `.env`, `play-service-account-prod.json`, `chatic-dou.keystore` |

| Path                                                  | What                                                                    |
| ----------------------------------------------------- | ----------------------------------------------------------------------- |
| `apps/mobile/fastlane/.env`                           | key IDs, keystore passwords, Play tracks; key paths are bare filenames  |
| `apps/mobile/fastlane/AuthKey_*.p8`                   | App Store Connect API key                                               |
| `apps/mobile/fastlane/play-service-account-dev.json`  | Play service account of the dev app                                     |
| `apps/mobile/fastlane/play-service-account-prod.json` | Play service account of the prod app (a different Google Cloud account) |
| `apps/mobile/android/app/chatic-dou.keystore`         | Android upload keystore                                                 |

Anyone holding these files can upload to the dev and prod store apps. They stay on the deploying Mac;
none of them is stored on GitHub. iOS also needs the Mac to sign for the Apple team: the lane signs automatically with the App Store Connect API key and
`-allowProvisioningUpdates`, and how a second team member's Mac gets the distribution certificate is
not decided yet. Android needs nothing beyond the keystore.

### Without the release command

The previous flow still works as an emergency path. It commits the version. Do not use it once a
`mobile-v*` tag exists: it ships the `versionCode` from `build.gradle`, which collides with the
tag-numbered builds already in the stores. Dev goes through `yarn mobile:release dev` and prod through
`yarn mobile:release prod`.

```bash
yarn mobile:version patch          # major | minor | patch | build — edits build.gradle and pbxproj, commits
yarn mobile:deploy:dev -m "fix chat image upload bug"
yarn mobile:deploy:prod -m "0.19.1 stability improvements"
yarn mobile:deploy:ios:dev -m "..."     # one platform only
```

- The release notes become TestFlight's "What to Test" and the Play release notes (`PLAY_LOCALE`,
  default `en-US`); write them in English.
- A store rejects a re-upload of the same build number (`versionCode`/`CFBundleVersion`).
- iOS deploy waits for build processing to finish before it can apply the changelog (can take minutes
  to tens of minutes).
- iOS deploy then uploads the archive's dSYMs to Crashlytics. With bitcode off, the archived binary
  is the one the store ships and App Store Connect generates no dSYMs of its own, so there is
  nothing to fetch back from it. A failed symbol upload is logged with a retry command and does not
  fail the deploy — the build is already on TestFlight by then.

## Version and build number

- **Tag**: `mobile-v<version>-<build>`, for example `mobile-v0.33.0-100`, annotated, on the built
  commit, made only after an upload succeeded, and never moved. The `mobile-` prefix keeps these apart
  from the desktop releases' tags; everything here reads `mobile-v*` tags only.
- **Build number**: one more than the highest of the `mobile-v*` tags' builds, the latest build in the
  store apps this run uploads to, and the `versionCode` in `build.gradle`. iOS and Android share it.
  The store is read because a run can put a binary in the store and fail before it tags. `--build`
  (or the `build` input) sets the number by hand; it must not be lower than the computed one.
- **Base version**: the last prod release's version; before the first prod tag, the `versionName` in
  `build.gradle`.
- **Bump**, proposed from what reached the binary since the base (labels are not used):

    | Proposed | When                                                                                    |
    | -------- | --------------------------------------------------------------------------------------- |
    | major    | a commit has `!` after the type, or `BREAKING CHANGE:` in the body. `auto` ships minor  |
    | minor    | a new `*.m`, `*.mm` or `*.swift` file under `ios/`, or `*Package.kt` under `android/`   |
    | minor    | a new `dependencies` entry in `apps/mobile/package.json`, or a changed `Podfile.lock`   |
    | minor    | a new `uses-permission` in `AndroidManifest.xml` or `*UsageDescription` in `Info.plist` |
    | patch    | anything else, including `feat` commits with no native signal                           |

    Build configuration — `build.gradle`, `gradle.properties`, `settings.gradle`, ProGuard rules,
    `project.pbxproj`, `*.xcconfig`, the Fastfile — is not a signal. Over the sixty days before this rule,
    it matched the bump people chose in 21 of 23 releases; a `feat`-based rule matched 8.

- **Proposed version**: the base bumped by that unit, never lower than a dev tag already on the
  branch.
- **Injection**: Android takes `-PversionCode` / `-PversionName` over the values in `build.gradle`;
  iOS has the four app targets in `project.pbxproj` rewritten before the archive and the file put back
  after the upload (the notification extensions keep `1.0 (1)`). The lanes read `VERSION_NAME` and
  `BUILD_NUMBER`; with both unset they ship the file values, which is what a local deploy does.
- **The numbers in `build.gradle` and `project.pbxproj` go stale on purpose.** They are the floor for a
  local build, so a local debug build showing an older version is expected.

## Which commits count

A commit counts when it changes a file that reaches the binary: `apps/mobile/**` or the source of a
library `mobile` depends on in the Nx project graph (`npx nx graph --file=…`, walked from the project
whose root is `apps/mobile`, nested libraries included). Markdown, `docs/`, tests (`__tests__/`,
`*.test.*`, `*.spec.*`, `src/test/`), stories, `apps/mobile/e2e/`, `apps/mobile/fastlane/`, Nx, Jest and
ESLint configuration and `.gitignore` do not count, and neither do the old `bump app versions`
commits. A library nested inside a dependency's folder counts only when `mobile` depends on it too.

Team notes cover the commits since the last `mobile-v*` tag on the branch. Each commit's pull request
comes from `GET /repos/{owner}/{repo}/commits/{sha}/pulls`; a pull request takes the highest type
among its counted commits and is listed once, under `Breaking`, `Features`, `Fixes`, `Improvements` or
`Other`. The DoU channel card carries the same list under Korean headings.
Author names go through the `replacers` of `.github/release-drafter.yml`.

## GitHub release

Titled `DoU Mobile <version> (<build>)`, a pre-release while the build has only reached the dev app
and a full release once it reaches prod, always created and edited with `--latest=false`: the repository's Latest release is the desktop prod
build, and a mobile release taking it would change where desktop downloads point. The body holds the
upload table (a dev row and, once shipped, a prod row: time, the result for iOS and for Android, who
ran it, the run), the team notes, the store notes, the
bump and its reason, the commit and a link to the changes since the previous tag.

`.github/workflows/mobile-release-finish.yml` writes it on a Linux runner, for a tag that is already
on `origin`. It needs no deploy key: the only secrets it reads are the channel's `DOU_WEBHOOK_URL`,
`DOU_WEBHOOK_TOKEN` and `DOU_CHANNEL_ID`, which live only on GitHub, so a deploying Mac needs no webhook
values. It rebuilds the plan for that tag (the commits since the tag before it), creates or edits
the release, comments once on each included pull request ("Shipped in dev 0.33.0 (100)", then
"Shipped in prod …") and posts the DoU card, marked `[prod]` for prod and with the branch for a
release-branch build. A local run starts it with `workflow_dispatch`, with these inputs (`tag`, `env`, `platform` — the result per platform, such as
`ios=uploaded,android=failed` — `store_notes`, `team_notes`); each defaults to what the tag message
records, so `yarn mobile:release finish <tag>` needs only the tag. A prod finish keeps the dev row
from the existing release and needs the prod results the first time
(`finish <tag> --env prod --results ios=uploaded,android=uploaded`); later it reuses the prod row.

If the upload succeeded but the finish step failed, run only the finish step again. Never upload a
platform again that the tag records as `uploaded` or `incomplete`: the store already holds that build
number. A platform recorded as `failed` or `skipped` goes up with `dev --tag <tag>`, or for prod with
`prod <platform> --tag <tag>`.

## Android native module linking

The Android build links each native library from a list it caches in
`android/build/generated/autolinking/autolinking.json`, the output of
`npx @react-native-community/cli config`. iOS has no such cache: `pod install` and `Podfile.lock`
carry the list.

The list is rebuilt only when a file it is keyed on changes. React Native's default keys it on the
lockfiles next to `apps/mobile/package.json`, and this monorepo has none there: its lockfile is the
root `yarn.lock`. So a build that ran after a native library was added to `package.json` but before
`yarn install` put it in `node_modules` cached a list without it, and nothing ever refreshed it. The
app then shipped the library's JS without its native module. App 0.32.1 shipped that way: the
runtime's network signal (`@react-native-community/netinfo`) threw `NativeModule.RNCNetInfo is null`
on Android, while iOS was fine.

`android/settings.gradle` therefore names the root `yarn.lock` alongside `package.json` and
`react-native.config.js`, so an install that changes the lockfile rebuilds the list. Deleting
`android/build/generated/autolinking/` forces the same rebuild by hand.

## Android code shrinking (R8)

Release builds run R8, which shrinks and renames the app's Java/Kotlin classes; debug builds do not.
The JS side is unaffected — it already ships as Hermes bytecode. Resource shrinking stays off: the
push service looks up `app_scheme` by name with `getIdentifier`, which is exactly what the resource
shrinker gets wrong.

- **Breakage shows up at runtime, not at build time.** Anything looked up by name — reflection, a
  WebView `@JavascriptInterface`, JNI — fails as `ClassNotFoundException`/`NoSuchMethodException`
  only once that path runs. React Native modules are already kept by react-android's own rules; the
  app-specific exceptions live in `android/app/proguard-rules.pro`, each with its reason. The one
  that matters most is `BuildConfig`: `react-native-config` reads it by reflection, so without the
  rule every `Config` value is empty in release only.
- **Adding a native library or a reflective lookup** means building a release APK and exercising
  that path on an emulator before shipping it. A debug build proves nothing here. To build one
  without the release keystore, inject the debug key:
  `./gradlew assembleDevRelease -x uploadCrashlyticsMappingFileDevRelease -Pandroid.injected.signing.store.file=$PWD/app/debug.keystore -Pandroid.injected.signing.store.password=android -Pandroid.injected.signing.key.alias=androiddebugkey -Pandroid.injected.signing.key.password=android`
  (the `-x` keeps a local test build's mapping out of Crashlytics).
- **R8 does not hide env values.** `react-native-config` writes every key of `.env.dev`/`.env.prod`
  into the APK twice — as a `BuildConfig` field and as a string resource — and R8 only ever touches
  the first. Anything in those files ships with the app, so a value that must stay on the build
  machine does not belong there.
- **Stack traces stay readable.** The Crashlytics gradle plugin uploads the mapping file during the
  release build, and the AAB carries it to Play, so neither console needs a manual upload.

## Components

| File                                          | Role                                                                                                                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/version-mobile.js`                   | version bump. Treats Android `build.gradle` as the single source of truth and aborts if iOS has drifted from it. Test: `yarn mobile:version:test`                                                   |
| `scripts/deploy-mobile.sh`                    | deploy entry point — collects the release message, then dispatches the fastlane lane                                                                                                                |
| `scripts/mobile-release/`                     | `yarn mobile:release`: `plan`, `dev`, `prod`, `finish`, `status` on a Mac; `finish.js` inside the finish workflow; `ios-version` for the Fastfile. Test: `scripts/__tests__/mobile-release.test.js` |
| `.github/workflows/mobile-release-finish.yml` | GitHub release, PR comments and DoU card for a pushed tag (Linux)                                                                                                                                   |
| `apps/mobile/fastlane/Fastfile`               | four upload lanes (`ios dev\|prod`, `android dev\|prod`) and `latest_build` per platform, which reads the store's latest build number                                                               |
| `apps/mobile/fastlane/.env`                   | credentials (gitignored); template at `.env.example`                                                                                                                                                |

## Troubleshooting

- **iOS signing failure** — the project uses Automatic signing; the lane refreshes signing assets
  itself with `-allowProvisioningUpdates` and the ASC API key. If it still fails, open the scheme once
  in Xcode to check its signing status.
- **Play upload 403** — check Play Console → Setup → API access that the service account is invited
  to that package (the dev app especially).
- **Version-mismatch error** — `version-mobile.js` aborts with "out of sync" when one platform was
  edited by hand. Align both files' version fields manually, then retry.

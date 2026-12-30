# stores — global client state, and the preference-store migration

Covers `apps/web/src/app/stores` (10 files) and the handful of `app/hooks`/feature hooks that read
and write settings through it. Two different things live under this one folder name, and the
folder itself only fully explains the first:

1. **Transient client-only state** — five zustand stores, none of them persisted.
2. **Preference plumbing** — types, constants and defensive parsers for the settings that used to
   live in a single `usePreferenceStore` and now live in [`@chatic/config`](../../../../libs/foundation/config/README.md)'s
   `ui.*` registry keys (ADR-0079/0080). The lane/persistence policy is that library's canon; this
   section says only how apps/web wires into it.

## Transient zustand stores

None of these persist anything. Most are scoped to one interaction and reset (or simply unmounted)
when it ends; `useChannelSyncMarkStore` is the exception — it only ever accumulates, for the life of
the app session, and a relaunch re-earns every mark from an empty store.

| Store                     | File                         | Holds                                                                                                                                                                |
| ------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useMessageJumpStore`     | `useMessageJumpStore.ts`     | The pending "scroll to this message" target for a search-result jump, keyed by `channelId`/`chatNo` plus a `nonce` so a repeat jump to the same message still fires. |
| `useAddCloudRequest`      | `useAddCloudRequest.ts`      | Whether the "add a cloud" flow should open, raised from `home` and consumed by `AddCloudFlowHost`.                                                                   |
| `useEmailBindRequest`     | `useEmailBindRequest.ts`     | The cloud id awaiting a recovery email, raised by cloud management's information screen and consumed by `EmailBindRequestHost`.                                      |
| `usePendingInviteChannel` | `usePendingInviteChannel.ts` | The room an accepted invite hands over, opened by `useOpenPendingInviteChannel` wherever leaving the accept screen lands.                                            |
| `useChannelSyncMarkStore` | `useChannelSyncMarkStore.ts` | Which clouds have had their channel delta answered this session, so an empty cache is not read as an empty cloud — [data-flow.md](./data-flow.md).                   |

`useAddCloudRequest` and `useEmailBindRequest` exist because features do not import each other
(design principle 4 in the [app README](../../README.md)): the subscription flow and the screens
that need to trigger it live in different feature folders, so triggering it goes through a store
that a runtime-mounted host (not a feature) subscribes to.

A `useMessageJumpStore` target for a thread reply also names its thread (`threadRootNo`), because
the room never draws a reply. `isJumpTargetFor` decides which surface takes a target — the room, or
that one thread — and a surface that unmounts drops a target aimed at it, so it cannot replay the
next time the same room or thread opens.

## The preference-store migration

Permanent app settings are no longer one `usePreferenceStore` — they moved to `@chatic/config`'s
registry keys (`ui.*`). `app/stores/` keeps only the parts that have nothing to do with where a
value is stored:

- `preferenceKeys.ts` — the `Theme`, `ChannelSortMethod` and `HomeSectionId` types,
  `DEFAULT_CHANNEL_SORT`, `CLOUD_PROMO_DISMISS_TTL_MS`, `MAX_RECENT_SEARCHES`.
- `preferenceParsers.ts` — defensive parse/normalize functions for the `type: 'json'` keys
  (`channelSort`, `homeSectionsCollapsed`, `recentSearches` and `recentMiniAppSearches`, `miniAppArrangement`, `cloudPromoDismissedAt`) plus
  `parseThemeBridgeValue` for the legacy native theme envelope. `@chatic/config` only validates
  that a `json`-typed value is parseable JSON; it has no notion of what shape a "channel sort map"
  should have, so that product-shape validation lives here.

- `placeScope.ts` — `placeScopeKey(cid, sid)` returns `"<cid>:<sid>"`, or `null` when either half is
  unknown, and every writer no-ops on `null`: a site id is unique only inside its cloud, so a bare place
  id would let one cloud inherit another's pins. `isPlaceScopeKey` checks a stored key.
- `pinnedChannels.ts` — `normalizePinnedChannels`/`setChannelPinned`/`setPinnedChannelOrder`/
  `usePinnedChannels(scope)` over `ui.pinnedChannels` (`local` lane, through `runtime.settings`). Reads and writes normalize, so a
  malformed record costs the pins, not the screen, and is repaired by the next write. A reorder rewrites
  only the slots the listed pins occupy: a pin missing from the incoming list keeps its place, and an id
  that is not pinned is dropped rather than pinned.

desktop-web keeps its own copy of these two files, with the channel and rail order beside them
(`apps/desktop-web/docs/storage/sidebar-preferences.md`). The apps run on different devices and their
sidebar handling may move apart, so neither imports the other's.

### Registry keys and their hooks

| Registry key                | Retired `PreferenceState` field       | Consuming hook                                               |
| --------------------------- | ------------------------------------- | ------------------------------------------------------------ |
| `ui.theme`                  | `theme`                               | `useTheme` (`app/hooks`) — see [theme.md](../shell/theme.md) |
| `ui.blurLastMessage`        | `blurLastMessage`                     | `useBlurLastMessage` (`app/hooks`)                           |
| `ui.onboardingCompleted`    | `isFirstRun` (opposite polarity)      | `useOnboarding` (`app/hooks`)                                |
| `ui.pushMuted`              | `pushMuted`                           | `useDevicePushMute` (`features/mypage/hooks`)                |
| `ui.channelSort`            | `channelSort`                         | `useChannelSort` (`app/hooks`)                               |
| `ui.pinnedChannels`         | `pinnedChannels`                      | `usePinnedChannels` (`app/stores/pinnedChannels.ts`)         |
| `ui.channelOrder`           | — (new registry key, no legacy field) | none here (desktop-web's `useChannelOrder`)                  |
| `ui.homeSectionsCollapsed`  | — (new registry key, no legacy field) | `useHomeSections` (`features/home/hooks`)                    |
| `ui.photoGridColumns`       | — (new registry key, no legacy field) | `usePhotoGridColumns` (`features/channels/hooks`)            |
| `ui.photoSendGrouped`       | — (new registry key, no legacy field) | `usePhotoSendGrouping` (`features/channels/hooks`)           |
| `ui.recentSearches`         | `recentSearches`                      | `useRecentSearches` (`features/search/hooks`)                |
| `ui.recentMiniAppSearches`  | — (new registry key, no legacy field) | `useRecentKeywords` (`app/hooks`)                            |
| `ui.miniAppArrangement`     | — (new registry key, no legacy field) | `useMiniAppArrangement` (`features/miniapps/hooks`)          |
| `ui.dismissedUpdateVersion` | `dismissedUpdateVersion`              | `useAppUpdatePrompt` (`features/appUpdate/hooks`)            |
| `ui.cloudPromoDismissedAt`  | `cloudPromoDismissedAt`               | `useCloudPromo` (`features/home/hooks`)                      |
| `ui.language`               | — (the legacy field was never used)   | `useLanguagePreference` (`features/mypage/hooks`)            |
| `ui.font`                   | — (new registry key, no legacy field) | `useFontChoice` (`features/mypage/hooks`)                    |

Every hook reads with `runtime.settings.useConfigValue('ui.x')` and writes with
`runtime.settings.set('ui.x', value, { lane })` — **the lane is fixed per key, not a caller's choice.** The
four keys with `persist: 'shell'` (`theme`, `language`, `blurLastMessage`, `onboardingCompleted`) must write
with `{ lane: 'shell' }`: a `local` write lands in a lower-priority row than a native-hydrated
`shell` value and is silently shadowed (`ConfigLanePolicy`'s row order, in the
[`@chatic/config` README](../../../../libs/foundation/config/README.md)). Every other key here is
`persist: 'local'`, written with `{ lane: 'local' }`.

```bash
grep -rn "lane: 'shell'" apps/web/src/app/hooks apps/web/src/app/features --include='*.ts'
```

`canceledInvites` is not in this table — it never became a config key. A hidden sent invite is a
`dismissedAt` stamp on its invite cache row instead; the short-lived localStorage list that came
before it (`dou.relayInvite.locallyCanceled.v1`) was folded into the cache by a one-time migration
that has since been retired. `language` and `debugSettings` are also absent: `usePreferenceStore` never
actually managed either (see "Out of scope" below), so neither moved.

## Storage model

`@chatic/config`'s lane and `persist` policy is canonical (linked above). Two things are specific
to how apps/web sits on top of it:

1. **A `persist: 'shell'` key is written to both the native bridge and a local mirror.**
   `ConfigFacade` resolves `storageFor('shell')` to `local` storage too, so a value written on a
   plain browser tab (no shell) still survives the next reload — when a shell is present, its
   `shell` lane always wins (the priority order never changes).
2. **`ui.theme` is the one exception.** Its storage key is not `@chatic/config`'s namespaced key
   (`@chatic/config.ui.theme`) — it is still the legacy `vite-ui-theme`, because three apps
   (web, desktop-web, block-kit-builder) read and write that exact key directly
   in their pre-paint scripts, and `@chatic/design-system-theme`'s `ThemeProvider` does too. `syncThemeFromSharedKey()`
   in `app/config/themeSharedKeySync.ts` re-mirrors `vite-ui-theme` into `ui.theme`'s
   namespaced storage on every boot, and `useTheme.ts`'s `setTheme` writes `vite-ui-theme` directly
   in addition to calling `runtime.settings.set()`. Full detail in [theme.md](../shell/theme.md).

## Theme mirror at boot — `themeSharedKeySync.ts`

`main.tsx` calls `syncThemeFromSharedKey()` **before** `startRuntime`, whose first step is
`config.init()`, because `hydrateStorage()` (inside `init()`) is what reads the value it writes. It is
the permanent, every-boot mirror described above — not a migration — so it never deletes
`vite-ui-theme`.

There is no carry-over of values older builds wrote under the pre-registry `chatic-*` keys
(`chatic-blur-last-message`, `chatic-pinned-channels`, …). That one-time step was retired: an
install that has not booted since before the registry existed starts from each key's default.

## Native hydration fallback — `PreferenceLoader`

Only three keys (`ui.blurLastMessage`, `ui.onboardingCompleted`, `ui.theme`) have an async fallback
to the legacy native bridge. Every app this page runs in injects the `CHATIC_APP_CONFIG_BAG` boot
envelope and takes writes through `SaveConfigValue`, but a value set while an app from before the bag
(below 0.24.1) was installed lives only in the app's legacy preference store, and the app never moves
it into the bag. So when the bag and the local mirror leave `runtime.settings.snapshot(key)?.isOverridden`
false for one of these keys, `PreferenceLoader` calls the legacy `FetchPreference` bridge and writes
the result with `{ lane: 'shell' }`, leaving the value in the local mirror so the next boot resolves
synchronously without this fallback. Writes no longer go to the legacy store: `shellKvAdapter` only
sends `SaveConfigValue`/`ClearConfigValue`.

`isFirstRun` (legacy, `true` = onboarding not done) inverts to `onboardingCompleted` (`true` = done)
in that fallback path — the two fields have opposite polarity. The theme value can arrive in the
mobile zustand-persist JSON envelope, which `parseThemeBridgeValue` normalizes.

## The language choice — `ui.language`

It is stored the way the theme is. Settings' language sheet goes through `useLanguagePreference`
(`features/mypage/hooks/`), which makes three writes:

1. `runtime.settings.set('ui.language', choice, { lane: 'shell' })` — the shell's config store, read back as
   the boot envelope (`CHATIC_APP_CONFIG_BAG`) on the next launch, and mirrored into
   `@chatic/config.ui.language` for a browser with no shell;
2. `SavePreference('language', choice)`, confirmed with one retry (`syncLanguageChoiceToShell`,
   `app/bridge/`) — the shell's own `languageStore`, which its alerts and push banners follow. The
   choice goes over as is, `system` included;
3. `i18n.changeLanguage(...)`, so the screen follows at once.

The shell follows the choice from the release that carries it: its own copy and the push banners
use the pinned language, else the device's — see
[`apps/mobile/docs/system/language.md`](../../../mobile/docs/system/language.md). `PreferenceLoader`
also resends the stored choice once per native boot. The sheet only sends on change, and a choice
made while an older shell was installed was kept there in a format the current shell discards.

`src/i18n/index.ts` picks the boot language while it is being imported — before `main.tsx`'s
`startRuntime` has run `config.init()` — so it cannot ask `runtime.settings.get`.
`readStoredLanguagePreference` reads the same two places the resolver would, in the same order: the
boot envelope, then the local mirror. The theme has a pre-paint read for the same reason.

`PreferenceLoader`'s legacy `FetchPreference` fallback does **not** read `ui.language` back from the
shell. An older shell's store holds a zustand envelope with the device default or the language in
effect at the time — a guess and a pick in one value — and a current shell's choice already reaches
the web through the boot envelope.

`system` is resolved on every boot, from the device languages in order — the shell's injected
`CHATIC_APP_CURRENT_LANGUAGE` first, then `navigator.languages`. The shell's value has to come first
because inside the iOS WebView `navigator.language` is the app bundle's localization, which is
English only, not the device's. Nothing supported → `en`.

This replaced i18next-browser-languagedetector, which wrote the language in effect into
`@${PROJECT}_${ENV}.i18nextLng` — the first-launch guess, and every change the old sheet made — and
read that back first ever after. The device setting was looked at once, and on iOS it answered
English for everyone. That stored value is not carried over: a guess and a choice sit in the same key
and cannot be told apart, and on iOS the stored `en` is the bug itself. **Every existing install
starts on `system`, and someone who had picked a language other than the device's picks it once
more.** The decision and its alternatives are ADR-0138.

That key is no longer written. Its last reader was lemon-web-core's `x-lemon-language` header, which
read the name under its own prefix and storage and so was never sent in a deployed build; with that
SDK gone, nothing reads the key at all. An install that has it keeps a dead value.

## Out of scope (deliberately)

- **`debugSettings`** (`chatic_debug_mode`) — a dead declaration even under `usePreferenceStore`:
  the URL-toggle feature it backed was removed (ADR-0080 decision 13). Never became a config key.
- **`language`** — nothing in the repo reads or writes `chatic-language`, so there was nothing to
  carry over. The language choice is `ui.language` now (`system` · `ko` · `en`, default `system`),
  but it did not come through this store — see [above](#the-language-choice--uilanguage).
- **Mobile's `debugSettingsStore`** (`mockServiceMode`, `overlay*`, …) — apps/web has no screen that
  would use it, so it was never integrated. `logUploadHold`/`debugModeEnabled` already work through
  their own dedicated bridge messages, independent of this store.
- **Session and tokens** — held by `@chatic/session` and written only by `@chatic/auth`; the app reads
  them through `runtime.session` from `@chatic/runtime-react`, not this folder.

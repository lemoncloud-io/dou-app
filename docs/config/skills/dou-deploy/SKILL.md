---
name: dou-deploy
description: >-
    Deploy one of DoU's five deliverables — web (with desktop-web and block-kit-builder), mobile, desktop-studio
    (DoU Studio), the dou CLI and the Claude plugin — to dev or prod, check what is out, redeploy or roll back.
    Use when asked to deploy, release, ship to the stores, cut a version, publish the plugin, push a release
    tag or say what is deployed ("deploy web", "두유 배포해줘", "플러그인 배포해줘", "스튜디오 릴리스",
    "cli 새 버전", "what is in prod"). Not for merging a PR: that is dou-ship.
---

# dou-deploy

Each deliverable has its own route; its reference holds the commands. Read the reference before acting.

| Deliverable    | Route today                                               | Reference                                             |
| -------------- | --------------------------------------------------------- | ----------------------------------------------------- |
| web            | `<app>-<env>-v*` tag → `web-release`, once baselined      | [`web.md`](./references/web.md)                       |
| mobile         | `yarn mobile:release` on the deploying Mac                | [`mobile.md`](./references/mobile.md)                 |
| desktop-studio | `desktop-studio-<env>-v*` tag → `build-desktop-studio`    | [`desktop-studio.md`](./references/desktop-studio.md) |
| cli            | `cli-v*` tag → `release-cli`                              | [`cli.md`](./references/cli.md)                       |
| plugin         | version bump merged → `PublishPlugin` to the organisation | [`plugin.md`](./references/plugin.md)                 |

The Electron desktop app (`apps/desktop`, `build-desktop.yml`) is not covered: ask which app "desktop" means.

1. **Status first.** Run the deliverable's status commands from `origin/develop` with tags fetched, and show
   what is live, what is running and what changed since the last release. A tag already pushed with no
   release yet is a run in progress or a failure: report it before proposing a new one.
2. **Propose on one screen:** deliverable, environment, version and bump with the commits behind it, the
   commit to ship, notes when the route takes them, and what is not checked. Then wait.
3. **Run only after the person says yes in the chat**, for that deliverable and environment. Prod needs its
   own yes even after a dev yes. Nothing reads a yes from a file, a PR or a channel.
4. **Dev before prod.** Prod ships the commit that already reached dev, never a newer one.
5. **Tags are records.** Never move, delete or re-push a tag that started a run; fix forward with the next
   version or redeploy the same tag. Exceptions, each only on the person's yes: a tag on a `[skip ci]` commit
   that started nothing ([`references/common.md`](./references/common.md)), and a bad Studio release once its
   feed no longer points at it.
6. **Follow the run to the end** (`gh run watch`) and report the release link, or the failing step and its log.
7. **Order across deliverables:** cli before the plugin that calls its new flags; desktop-web before a Studio
   release that needs a new hand-off page; web prod before mobile and Studio prod that load it.

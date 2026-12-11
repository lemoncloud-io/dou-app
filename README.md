<p align="center">
  <img src="assets/src/logo/logo.png" alt="DoU Logo" width="120" />
</p>

<h1 align="center">DoU</h1>

<p align="center">
  <strong>A full-stack, cross-platform messaging & community app built with React, React Native, and Nx</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19.2-61DAFB?logo=react&logoColor=white&style=flat-square" alt="React 19.2" />
  <img src="https://img.shields.io/badge/React_Native-0.83-61DAFB?logo=react&logoColor=white&style=flat-square" alt="React Native 0.83" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white&style=flat-square" alt="TypeScript 5.9" />
  <img src="https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white&style=flat-square" alt="Vite 7" />
  <img src="https://img.shields.io/badge/Nx-22-143055?logo=nx&logoColor=white&style=flat-square" alt="Nx 22" />
  <img src="https://img.shields.io/badge/License-Apache_2.0-green?style=flat-square" alt="Apache 2.0 License" />
</p>

<p align="center">
  <a href="#getting-started">Getting Started</a> &nbsp;&middot;&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;&middot;&nbsp;
  <a href="#contributing">Contributing</a>
</p>

---

## Overview

DoU is an Nx monorepo powering a real-time messaging and community platform — web, mobile, desktop, and admin interfaces and the libraries they share, from a single codebase. `npx nx show projects` lists every project.

| App                   | Description                                                        | Stack                              |
| --------------------- | ------------------------------------------------------------------ | ---------------------------------- |
| **Web**               | Main user-facing web app                                           | React 19 + Vite + Tailwind CSS     |
| **Admin**             | Admin dashboard                                                    | React 19 + Vite + Tailwind CSS     |
| **Mobile**            | iOS & Android native app — WebView shell around Web                | React Native 0.83 + WebView bridge |
| **Landing**           | Marketing site, policy pages & invite-link bounce page             | React 19 + Vite                    |
| **Desktop**           | Electron shell around Desktop Web                                  | Electron + electron-vite           |
| **Desktop Web**       | Web client rendered inside the Desktop Electron shell              | React 19 + Vite + Tailwind CSS     |
| **Block Kit Builder** | Visual editor for `@chatic/design-system-chat-core` message blocks | React 19 + Vite + Tailwind CSS     |

<details>
<summary><strong>Table of Contents</strong></summary>

- [Overview](#overview)
- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Development](#development)
- [Building & Deployment](#building--deployment)
- [Mobile Development](#mobile-development)
- [Environment Variables](#environment-variables)
- [CI/CD](#cicd)
- [Code Quality](#code-quality)
- [Contributing](#contributing)
- [License](#license)

</details>

## Key Features

- **Real-time messaging** via WebSocket with optimistic updates
- **Multi-provider auth** — OAuth, Apple Sign-In, Google Sign-In
- **Push notifications** — Firebase Cloud Messaging (iOS & Android)
- **In-App Purchases** — iOS & Android subscription management
- **Places** — Location-based community features
- **Deep linking** — iOS Universal Links & Android App Links
- **Theming** — Dark / light mode with system preference detection
- **i18n** — Multi-language support with auto-detection
- **Two component libraries** — generic Radix UI primitives (shadcn/ui) and the mobile web's design system

## Tech Stack

| Category         | Technology                                     |
| ---------------- | ---------------------------------------------- |
| **Framework**    | React 19.2, React Native 0.83                  |
| **Language**     | TypeScript 5.9 (strict mode)                   |
| **Build**        | Vite 7, Metro, Nx 22                           |
| **Styling**      | Tailwind CSS 3.4, Radix UI (shadcn/ui)         |
| **State**        | Zustand 5, TanStack Query 5                    |
| **Routing**      | React Router 6, React Navigation 7             |
| **Forms**        | React Hook Form 7                              |
| **i18n**         | i18next 25                                     |
| **Testing**      | Vitest 4, Jest 30, Testing Library, Playwright |
| **Code Quality** | ESLint 9, Prettier, Husky, Commitlint          |

## Architecture

```mermaid
graph TB
    subgraph Apps
        WEB["apps/web<br/>React Web App<br/><i>:5003</i>"]
        ADMIN["apps/admin<br/>Admin Dashboard<br/><i>:5001</i>"]
        LANDING["apps/landing<br/>Landing Page<br/><i>:5004</i>"]
        DESKWEB["apps/desktop-web<br/>Desktop Web Client<br/><i>:5005</i>"]
        BKB["apps/block-kit-builder<br/>Block Kit Builder<br/><i>:5006</i>"]
        MOBILE["apps/mobile<br/>React Native shell"]
        DESKTOP["apps/desktop<br/>Electron shell"]
    end

    subgraph Core["Core Libraries"]
        DATA["data<br/>Headless Data Layer"]
        HTTP["http<br/>Request Execution & Policy"]
        CONFIG["config<br/>Runtime Settings"]
        UIKIT["design-system-primitives<br/>Radix/shadcn Primitives"]
        WEBUIKIT["web-ui-kit<br/>Mobile Web Design System"]
        BLOCKKIT["design-system/chat/core<br/>Block Kit Reader & Renderer"]
        SHARED["shared<br/>Utils & Hooks"]
        THEME["design-system-theme<br/>Dark / Light Mode"]
    end

    subgraph Runtime["Runtime Libraries"]
        RUNTIME["runtime<br/>Engine · Remote · App API · Declaration"]
        RREACT["runtime-react<br/>Hooks & React Host"]
        RWEB["runtime-web<br/>Web Adapter"]
        RMOBILE["runtime-mobile<br/>Native Adapter"]
        LAYERS["session · transport · sync · auth<br/>Core Runtime Layers"]
    end

    subgraph Native["Native Bridge Libraries"]
        BRIDGES["bridges<br/>WebView Transport · Host Profile"]
        APPMSG["bridge-messages<br/>Bridge Message Vocabulary"]
        DB["db<br/>Cache Storage Engines"]
        LOGGER["logger<br/>Cross-Platform Logging"]
    end

    MOBILE --> BRIDGES & APPMSG
    DESKTOP --> DESKWEB
    WEB --> UIKIT & WEBUIKIT & SHARED
    WEBUIKIT --> UIKIT
    WEB & DESKWEB & BKB --> BLOCKKIT
    WEB --> RREACT & BRIDGES
    DESKWEB --> UIKIT & SHARED & THEME & RREACT
    ADMIN --> UIKIT & SHARED & RREACT
    LANDING & BKB --> THEME
    RREACT --> RUNTIME
    RUNTIME --> LAYERS & CONFIG
    LAYERS --> DATA & HTTP
    WEB & DESKWEB & ADMIN & LANDING --> RWEB
    MOBILE --> RMOBILE
    RWEB & RMOBILE --> RUNTIME
    DATA --> HTTP
    RWEB & RMOBILE --> DB
    DB --> DATA
```

### Project Structure

```
dou-app/
├── apps/
│   ├── web/                 # Main web application (port 5003)
│   ├── web-e2e/             # Playwright E2E of web inside a fake native shell
│   ├── shell-adapter/       # The app's side of the virtual mobile shell — `yarn local` (port 5007)
│   ├── admin/            # Admin dashboard (port 5001)
│   ├── landing/             # Marketing site & policy pages (port 5004)
│   ├── desktop-web/         # Web client for the Desktop shell (port 5005)
│   ├── desktop-web-e2e/     # Playwright E2E of desktop-web
│   ├── block-kit-builder/   # Block Kit visual editor (port 5006)
│   ├── mobile/              # React Native app (iOS + Android)
│   │   ├── android/
│   │   ├── ios/
│   │   └── src/
│   └── desktop/             # Electron shell (hosts desktop-web)
├── libs/
│   ├── foundation/          # Platform-free basics
│   │   ├── config/          # Runtime settings facade
│   │   ├── logger/          # Cross-platform logging core
│   │   ├── http/            # Request execution, retry & logging policy
│   │   ├── perf/            # Performance traces and their backends
│   │   ├── format/          # Pure value-to-value helpers (links, phone numbers, dates)
│   │   └── bridge-messages/ # Bridge message vocabulary (web <-> native)
│   ├── contracts/ports/     # Contracts between the runtime, the features and the platform
│   ├── core/                # Headless app logic
│   │   ├── session/         # Session state: tokens, selected cloud and site, identity
│   │   ├── transport/       # Socket slots and the HTTP manager
│   │   ├── sync/            # Keeps the cache current
│   │   ├── auth/            # Login, cloud entry, renewal, pairing, logout; the HMAC signer
│   │   ├── subscription/    # Subscription rules that run no payment
│   │   └── data/            # Headless data layer: model, api, local, repositories
│   ├── db/                  # Cache storage engines (IndexedDB / native SQLite / memory)
│   ├── storage/             # Key-value stores split by where a value lives
│   ├── runtime/             # The headless runtime
│   │   ├── core/            # Engine, remote, app API, declaration (@chatic/runtime)
│   │   ├── react/           # React bindings (@chatic/runtime-react)
│   │   └── adapters/        # web, hybrid-web, mobile and node adapters
│   ├── host/                # Host capabilities per platform (web, mobile, desktop, node)
│   ├── bridge/              # WebView bridge: client, host and the fake shell behind web-e2e
│   ├── mini-app/            # Sub WebView pages: protocol, host, sdk (published) and devtools
│   ├── push/                # Push handling for mobile and desktop
│   ├── sign-in/             # Social sign-in for the React Native app
│   ├── checkout/            # Checkout store and web checkout
│   ├── agent-tools/         # MCP tool list for AI agents and its permission gate
│   ├── design-system/       # Design system: tokens, assets, theme, primitives (shadcn/ui), components, patterns, chat
│   ├── policy-content/      # Legal text (terms, privacy, child safety)
│   └── subscription/ui/     # Subscription screen cards for the mobile form factor
├── assets/                  # Shared images, logos, icons
├── tools/eslint-rules/      # The workspace's own ESLint rules (`@nx/workspace-<name>`)
├── tools/reviewer-eval/     # Recall of the dou-reviewer agent on past defects and clean controls
├── plugins/dou/             # Claude plugin: skills that walk a person through connecting DoU
├── scripts/                 # Build, deploy, check and codegen scripts
├── docs/                    # ADRs (docs/adr/) and infra config (docs/infra/)
└── .github/workflows/       # CI/CD pipelines
```

### State Management Pattern

- **Server state** — TanStack Query for caching, background refetching, and optimistic updates
- **Client state** — Zustand stores for auth, theme, device info, and UI state
- **Local state** — React `useState` / `useReducer` for component-scoped data

### Mobile Architecture

The mobile app uses a **WebView + Native Bridge** pattern:

1. React Native shell provides native capabilities (push notifications, IAP, contacts, camera)
2. Web app runs inside a WebView
3. A bridge layer enables bidirectional communication between native and web

### Shared Library System

All apps share code through `@chatic/*` path aliases:

```typescript
import { runtime } from '@chatic/runtime-react';
import { Button } from '@chatic/design-system-primitives';
import { ThemeProvider } from '@chatic/design-system-theme';
```

An app reaches the runtime in two parts. Its declaration — `src/config/` and the entry point — names
one adapter per port from `@chatic/runtime-web` or `@chatic/runtime-mobile` and starts the runtime. In
the web apps everything else imports only `@chatic/runtime-react`: the domain names, `runtime.settings` for
config, `runtime.<port>` for what the host can do, and the hooks; lint keeps `@chatic/config`,
`@chatic/data-*`, the `@chatic/db-*` engines and the adapter packages out of it. See
[the runtime declaration](./libs/runtime/core/docs/declare/README.md#the-runtime-declaration).

Before editing a lib, read its own `README.md` — each one documents what it owns and, where a
decision's reasoning matters, links back to the ADR that made it (see [`docs/adr/`](docs/adr/)).

## Getting Started

### Prerequisites

| Tool               | Version  | Notes                                       |
| ------------------ | -------- | ------------------------------------------- |
| **Node.js**        | v22.15.1 | Use `nvm use` — `.nvmrc` is included        |
| **Yarn**           | 1.x      | Classic Yarn                                |
| **Xcode**          | Latest   | For iOS development                         |
| **Android Studio** | Latest   | For Android development                     |
| **CocoaPods**      | Latest   | For iOS dependencies                        |
| **Ruby**           | 3.2.9    | For CocoaPods — `.ruby-version` is included |

### Installation

```bash
# Clone the repository
git clone https://github.com/lemoncloud-io/dou-app.git
cd dou-app

# Use the correct Node version
nvm use

# Install dependencies
yarn install
```

### Environment Setup

Full checklist — which `.env` files, Firebase config, and (for release builds only) signing
credentials a fresh checkout needs — lives in **[ONBOARDING.md](./ONBOARDING.md)**.

> [!WARNING]
> Environment files (`.env`) must exist before building. The app will not start without them.

## Development

```bash
# The app, locally — the web inside the virtual mobile shell, no simulator (apps/shell-adapter/README.md)
yarn local                    # http://localhost:5007/__shell/ · dev; --env prod (:5017), --mode web|native

# Web app
yarn web:start                # http://localhost:5003

# Admin dashboard
yarn admin:start           # http://localhost:5001

# Landing page
yarn landing:start            # http://localhost:5004

# Desktop web client (served standalone, or hosted by the Desktop shell)
yarn desktop-web:start        # http://localhost:5005

# Block Kit Builder
yarn block-kit-builder:start  # http://localhost:5006

# Desktop — Electron shell + its web client, in one command
yarn desktop:start            # deployed desktop-web build
yarn desktop:start:local      # local desktop-web dev server

# Mobile — Local run: web dev server + Metro + the app, in one command
yarn mobile:ios:local         # iOS Simulator, WebView -> http://localhost:5003
yarn mobile:android:local     # Android Emulator, same address via `adb reverse`

# Mobile — Start Metro bundler only
yarn mobile:start

# Mobile — Run against the deployed web (dev/prod)
yarn mobile:ios:dev           # iOS Simulator
yarn mobile:android:dev       # Android Emulator

# Mobile — A feature's device scenario in one command (opt-in; see apps/mobile/docs/release/device-verify.md)
yarn mobile:verify home/open-room --platform ios
```

> [!NOTE]
> `mobile:*:local` needs `apps/mobile/.env` (the LOCAL env — same meaning as in web). Copy it once
> with `cp apps/mobile/.env.example apps/mobile/.env`. See
> [apps/mobile/docs/release/local-run.md](apps/mobile/docs/release/local-run.md).

> [!TIP]
> Run `npx nx graph` to visualize the dependency graph of all apps and libraries.

## Building & Deployment

### Build

```bash
# Build individual apps
yarn web:build:dev              # Development build
yarn web:build:prod             # Production build
yarn admin:build:dev
yarn admin:build:prod
yarn landing:build:dev
yarn landing:build:prod
yarn desktop-web:build:dev
yarn desktop-web:build:prod
yarn block-kit-builder:build:dev
yarn block-kit-builder:build:prod
yarn desktop:build               # Electron shell

# Build all apps at once
yarn build:all:dev
yarn build:all:prod
```

### Deploy

Deployment uses AWS S3 + CloudFront. Required environment variables:

| Variable                         | Description                       |
| -------------------------------- | --------------------------------- |
| `DEPLOY_BUCKET_NAME`             | S3 bucket name                    |
| `DEPLOY_DEV_CF_DISTRIBUTION_ID`  | CloudFront distribution ID (dev)  |
| `DEPLOY_PROD_CF_DISTRIBUTION_ID` | CloudFront distribution ID (prod) |

```bash
yarn web:deploy:dev              # Deploy web to dev
yarn web:deploy:prod             # Deploy web to prod
yarn admin:deploy:dev
yarn admin:deploy:prod
yarn landing:deploy:dev
yarn landing:deploy:prod
yarn desktop-web:deploy:dev
yarn desktop-web:deploy:prod
yarn block-kit-builder:deploy:dev
yarn block-kit-builder:deploy:prod

# Desktop is packaged, not deployed to S3/CloudFront
yarn desktop:package:mac:dev
yarn desktop:package:mac:prod:signed
yarn desktop:package:win:dev
yarn desktop:package:win:prod
```

> [!IMPORTANT]
> `desktop-web` deploys automatically on push to `develop`/`main`; `force-deploy.yml` (manual
> redeploy/rollback) covers Web, and `desktop-web` to prod only. The Desktop Electron shell loads
> `desktop-web` from a remote URL at runtime, so a `desktop-web` deploy reaches every running Desktop
> user immediately, and the only way back is a revert commit pushed through the same pipeline.

## Mobile Development

<details>
<summary><strong>iOS Commands</strong></summary>

| Command                               | Description                          |
| ------------------------------------- | ------------------------------------ |
| `yarn mobile:pod`                     | Install CocoaPods dependencies       |
| `yarn mobile:ios:local`               | Local run against the web dev server |
| `yarn mobile:ios:dev`                 | Run dev build on iPhone Simulator    |
| `yarn mobile:ios:prod`                | Run prod build on iPhone Simulator   |
| `yarn mobile:ios:dev:device`          | Run dev build on physical device     |
| `yarn mobile:ios:dev:release`         | Release dev build on Simulator       |
| `yarn mobile:ios:dev:release:device`  | Release dev build on device          |
| `yarn mobile:ios:prod:release`        | Release prod build on Simulator      |
| `yarn mobile:ios:prod:release:device` | Release prod build on device         |
| `yarn mobile:ios:clean`               | Clean iOS build artifacts            |

</details>

<details>
<summary><strong>Android Commands</strong></summary>

| Command                              | Description                          |
| ------------------------------------ | ------------------------------------ |
| `yarn mobile:android:local`          | Local run against the web dev server |
| `yarn mobile:android:dev`            | Run dev build on emulator            |
| `yarn mobile:android:prod`           | Run prod build on emulator           |
| `yarn mobile:android:build:apk:dev`  | Build dev APK                        |
| `yarn mobile:android:build:apk:prod` | Build prod APK                       |
| `yarn mobile:android:build:aab:dev`  | Build dev AAB (Play Store)           |
| `yarn mobile:android:build:aab:prod` | Build prod AAB (Play Store)          |
| `yarn mobile:android:install:dev`    | Install dev APK via ADB              |
| `yarn mobile:android:install:prod`   | Install prod APK via ADB             |
| `yarn mobile:android:clean`          | Clean Android build artifacts        |

</details>

### Mobile Platform Support

| Platform    | Min Version          | Target              |
| ----------- | -------------------- | ------------------- |
| **Android** | SDK 24 (Android 7.0) | SDK 36 (Android 15) |
| **iOS**     | See Xcode project    | Latest              |

## Environment Variables

The backend keys below (`VITE_ENV`, `VITE_PROJECT`, `VITE_HOST` and the endpoints) are shared by web,
landing and desktop-web through the root `.env.dev`, `.env.prod`, `.env.serve` and `.env.localhost`;
an app's own file wins over them. Which file each run reads, and why: ONBOARDING.md § Env and Firebase
files, ADR-0361.

<details>
<summary><strong>Web</strong> (<code>apps/web/.env</code>)</summary>

| Variable                     | Description                          |
| ---------------------------- | ------------------------------------ |
| `VITE_ENV`                   | Environment (`LOCAL`, `DEV`, `PROD`) |
| `VITE_PROJECT`               | Project identifier                   |
| `VITE_HOST`                  | App host URL                         |
| `VITE_OAUTH_ENDPOINT`        | OAuth API endpoint                   |
| `VITE_SOCIAL_OAUTH_ENDPOINT` | Social OAuth endpoint                |
| `VITE_IMAGE_API_ENDPOINT`    | Image API endpoint                   |
| `VITE_BACKEND_ENDPOINT`      | Backend API endpoint                 |
| `VITE_WS_ENDPOINT`           | WebSocket endpoint                   |
| `VITE_DOU_ENDPOINT`          | DoU API endpoint                     |
| `VITE_ARCHIVE_ENDPOINT`      | Log archive endpoint (optional)      |
| `VITE_SOC_ENDPOINT`          | Social API endpoint                  |

</details>

<details>
<summary><strong>Admin</strong> (<code>apps/admin/.env</code>)</summary>

| Variable                     | Description                          |
| ---------------------------- | ------------------------------------ |
| `VITE_ENV`                   | Environment (`LOCAL`, `DEV`, `PROD`) |
| `VITE_PROJECT`               | Project identifier                   |
| `VITE_HOST`                  | App host URL                         |
| `VITE_OAUTH_ENDPOINT`        | OAuth API endpoint                   |
| `VITE_SOCIAL_OAUTH_ENDPOINT` | Social OAuth endpoint                |
| `VITE_IMAGE_API_ENDPOINT`    | Image API endpoint                   |
| `VITE_BACKEND_ENDPOINT`      | Backend API endpoint                 |
| `VITE_WS_ENDPOINT`           | WebSocket endpoint                   |
| `VITE_DOU_ENDPOINT`          | DoU API endpoint                     |
| `VITE_ARCHIVE_ENDPOINT`      | Log archive endpoint (optional)      |
| `VITE_FRONT_ENDPOINT`        | Frontend URL for cross-linking       |
| `VITE_FIREBASE_*`            | Firebase web config (7 keys)         |

</details>

<details>
<summary><strong>Desktop Web / Block Kit Builder</strong></summary>

Same shape as Web's `VITE_*` variables (`apps/desktop-web/.env`,
`apps/block-kit-builder/.env` — each has its own `.env.example`). `desktop-web` additionally reads
`VITE_SOC_ENDPOINT`, `VITE_IAP_ENDPOINT` and `VITE_DEBUG_CODE`.

</details>

<details>
<summary><strong>Mobile</strong> (<code>apps/mobile/.env</code>)</summary>

`.env` is the LOCAL env, `.env.dev` / `.env.prod` are the built ones — the same split web uses.
Which file a build reads is decided by the build configuration (iOS `ENVFILE` build setting,
Android `envConfigFiles`), not by the script. See
[apps/mobile/docs/release/local-run.md](apps/mobile/docs/release/local-run.md).

| Variable                              | Description                                |
| ------------------------------------- | ------------------------------------------ |
| `VITE_ENV`                            | Environment (`LOCAL`, `DEV`, `PROD`)       |
| `VITE_WEBVIEW_BASE_URL`               | WebView base URL                           |
| `VITE_WS_ENDPOINT`                    | Read only by the app's own session runtime |
| `VITE_SUBSCRIPTION_IAP_SKUS_IOS`      | iOS IAP product SKUs                       |
| `VITE_SUBSCRIPTION_IAP_SKUS_ANDROID`  | Android IAP product SKUs                   |
| `VITE_SUBSCRIPTION_IAP_PLANS_ANDROID` | Android IAP plan IDs                       |
| `VIEW_APP_NAME`                       | Display app name                           |
| `VITE_GOOGLE_WEB_CLIENT_ID`           | Google OAuth web client ID                 |
| `ANDROID_KEYSTORE_FILE`               | Android keystore file path                 |
| `ANDROID_KEYSTORE_PASSWORD`           | Android keystore password                  |
| `ANDROID_KEY_ALIAS`                   | Android key alias                          |
| `ANDROID_KEY_PASSWORD`                | Android key password                       |

</details>

## CI/CD

| Workflow                | Trigger                                        | Description                                                                                                                                                                                                                                                    |
| ----------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify.yml`            | Pull requests, push to `develop`               | Doc links, doc language, code comment language, script tests, ratchets (comments, escape hatches, useEffect, knip, jscpd), lint, typecheck & test — only the projects listed as covered; excluded projects are named at the bottom of the file with the reason |
| `deploy-dev.yml`        | Push to `develop`                              | Auto-detect changed `desktop-web` / `block-kit-builder`, build & deploy to dev (`web` deploys by tag)                                                                                                                                                          |
| `web-cut.yml`           | Weekdays 10/14/17 KST (`web`), manual dispatch | Bump an app version on `develop` and push its `<app>-dev-v<version>` tag ([scripts/web-release](scripts/web-release/README.md))                                                                                                                                |
| `web-release.yml`       | `<app>-dev-v*` / `<app>-prod-v*` tag push      | Deploy the tagged commit to dev, or to prod after the prod guard                                                                                                                                                                                               |
| `deploy-prod.yml`       | Push to `main`                                 | Build, deploy to prod & create a GitHub release                                                                                                                                                                                                                |
| `force-deploy.yml`      | Manual dispatch                                | Force (re)deploy Web to dev or prod, or Desktop Web to prod — no other app                                                                                                                                                                                     |
| `build-desktop.yml`     | Manual dispatch                                | Build unsigned macOS `.dmg` + Windows `.exe` installers, publish to a rolling `desktop-dev` / `desktop-prod` GitHub Release (`publish` off: run artifacts only)                                                                                                |
| `build-desktop-win.yml` | Manual dispatch                                | Windows-only variant of the above                                                                                                                                                                                                                              |

`deploy-dev`/`deploy-prod` auto-detect which apps changed and only build/deploy the affected ones —
this is the only path that ships `desktop-web` (see the note in
[Building & Deployment](#building--deployment)). `verify.yml` was added later than the rest; before
it, nothing in CI ran a type check or a test. Its lint, typecheck and test steps cover only the
projects the change affects (`nx affected` against the PR's base, or on a push against the commit the
last successful `develop` run checked), and fall back to every project when the change touches a file outside `apps/` and `libs/`
that is not markdown — a root config Nx cannot map to a project. The gate runs as parallel jobs — `checks`
(doc checks, script tests, ratchets), `lint`, `typecheck` and `test` in four shards — and the `verify` job, under the
gate's old name, is green only when all of them are. Shards are dealt by `scripts/test-seconds.json`; refresh it from a
run of every project with `node scripts/test-shards.js --record <log>`. The `e2e` jobs run the web app in a real browser
inside a fake native shell ([apps/web-e2e](./apps/web-e2e/README.md)) when `web-e2e` is affected.

## Code Quality

```bash
# Lint
yarn lint                   # Check for issues
yarn lint:fix               # Auto-fix issues
yarn check:undefined-names  # Fail on TS2304 — a name used but never imported; run after moving symbols
yarn check:doc-links        # Fail on a dead markdown link, or an ADR link whose label and target disagree
yarn check:doc-korean       # Fail on untranslated Korean prose in a markdown file (AGENTS.md's English policy)
yarn check:code-korean      # Fail on untranslated Korean prose in a source code comment (same policy)
yarn check:env              # Fail when apps' local env files disagree on a backend (values never printed)
yarn ratchet:check         # Fail on more comments, escape hatches, useEffect, unused code or copy-paste than a file's baseline
yarn ratchet:update        # Lower the ratchet baselines to today's counts (never raises); see tools/eslint-rules/README.md
yarn gate                   # What CI's verify job runs, for the projects changed since origin/develop: checks, ratchets, lint, tsc -b, test; lowers and stages source/test-typecheck baselines that went down
yarn worktree:setup         # In a fresh git worktree: link/copy env and Firebase files like the main checkout, sync node_modules, nx sync
yarn hooks:install          # Once per clone, and after .claude/settings.json changes: copy the agent hooks to the main checkout's settings.local.json (see .claude/hooks/README.md)

# Format
yarn prettier               # Format all files
yarn prettier:staged        # Format staged files only

# Test
npx nx test web             # Test specific project
npx nx test                 # Run all tests
yarn web:e2e                # Web in a real browser, inside a fake native shell (apps/web-e2e/README.md)
yarn web:e2e:ui             # The same, in Playwright's UI mode (yarn web:e2e:install once first)
yarn desktop:test:sandbox   # Electron preload under sandbox — run when touching apps/desktop/src/preload

# Cache
yarn clean:cache            # Clear Vite/Nx caches
```

Pre-commit hooks (via Husky) automatically run linting and formatting on staged files. Commit messages are enforced with [Conventional Commits](https://www.conventionalcommits.org/) via Commitlint.

`yarn check:undefined-names` is deliberately outside those hooks — it type-checks every buildable
project (an app or lib with a `tsconfig.app.json`/`tsconfig.lib.json`, 23 today) and takes about 20
seconds, which is too slow per commit. Run it yourself after any
change that moves or extracts a symbol. It catches what nothing else here can: ESLint disables
`no-undef` on TypeScript files, Vite strips types without resolving free identifiers, and a test
only sees the error if something renders that line. Pass a project name to narrow it
(`yarn check:undefined-names desktop-web`).

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes using [Conventional Commits](https://www.conventionalcommits.org/) (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the Apache License 2.0. See the [LICENSE](LICENSE) file for details.

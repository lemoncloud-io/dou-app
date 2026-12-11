# Changelog

## [2026-12-11] - No version updates

### Bug Fixes

- (web/invite) open the link screen only after a sign-in a screen started

## [2026-12-11] - No version updates

### Features

- (web/invite) offer moving a cloud joined without sign-in from a home card (ADR-0409)

### Bug Fixes

- (web/invite) keep the handled cloud off the save screen and stay quiet on a closed sheet
- (web/invite) call the move to the account "연동" in the home card flow

### Other

- test: (web-e2e) map the cloud move and room search specs and use formal descriptions in the card copy

## [2026-12-11] - root@0.187.2, @chatic/web@0.108.2

### Features

- (web/home) name cloud kinds once and move device-only clouds from the cloud list

### Bug Fixes

- (web) label a partial link as a result, not a sentence
- (web) write cloud list descriptions in the formal register
- (web) call the cloud a phone linked for this browser linked, not open
- (web) call moving a device-only cloud into the account linking
- (web/home) draw the move button with the gray outline
- (web/home) call the cloud kinds my clouds and invited clouds

### Other

- test: (web-e2e) map the room search scenario to the search feature
- test: (web-e2e) drive every cloud list kind, sign-in state and link reply
- test: (web-e2e) render the cloud switcher baselines again for the new kind names
- test: (web-e2e) render the cloud switcher baselines again for the cloud kinds sheet

## [2026-12-11] - root@0.187.1, @chatic/web@0.108.1

### Bug Fixes

- (web) end the ios keyboard's syllable after a send and read the composer once per state

## [2026-12-11] - root@0.187.0, @chatic/web@0.108.0

### Features

- (web) make help one page with a chip per section
- (web) call sign-in methods linked in help, and answer signing in without a phone
- (web) make help its own screen with topics, opened from the login screen
- (config,web) one-screen login, the question before a phone sign-in, the move screen and help

### Bug Fixes

- (web/auth) say link instead of move on the cloud link screen
- (web) write login, link and help descriptions in the formal ending
- (web) say sign in with another device and can't link in login and help

### Other

- test: (web-e2e) list room-search.spec.ts in the feature map
- test: (web-e2e) map the login entry spec to auth and mypage
- test: (web-e2e) open device pairing by its test id on either login screen

## [2026-12-11] - No version updates

### Bug Fixes

- (agent-tools) raise an event for a thread reply

## [2026-12-11] - No version updates

### Features

- (web/mypage) move the help entry from my page into settings
- (web/mypage) add a help row and say link for moving a cloud
- (web/mypage) split my page by sign-in state, add sign-in methods and a logout summary
- (config) add the feature.auth.accountScreens flag, on in local and dev

### Bug Fixes

- (runtime) give the empty test snapshot its sign-in method
- (web/mypage,auth) name the method this sign-in used and settle the description tone
- (web/mypage) say link for sign-in methods and drop the blocked tooltip
- (web/invite) lighten the move button and drop the per-row badge
- (web/mypage) say another device and invited clouds on the account screens
- (web/mypage) brace the revoke warning and refresh the my visual baseline

## [2026-12-10] - root@0.186.2, @chatic/desktop-web@0.67.2

### Bug Fixes

- (desktop-web) jump a reaction notification to the message reacted to

## [2026-12-10] - root@0.186.1, @chatic/desktop-web@0.67.1

### Bug Fixes

- (desktop-web) name untitled rooms on the Claude permissions tab

## [2026-12-10] - No version updates

### Features

- (web/channels) say which room a thread opened from search lives in

## [2026-12-10] - No version updates

### Features

- (web/channels) search a room in place instead of on the search page (ADR-0415)

### Bug Fixes

- (design-system) let the search input shrink so its trailing slot stays on screen

### Refactor

- (web/channels) draw the room search controls with design-system components

## [2026-12-09] - No version updates

### Features

- (web/search,web/channels) search one room's messages from its header

## [2026-12-09] - No version updates

### Features

- (mypage) add cloud usage screen for cloud owners

### Bug Fixes

- (mypage) keep usage reads inside the history window and errors per section

### Other

- test: (mypage) avoid spreading a NodeList in the usage page test
- test: (mypage) cover the cloud usage screen and drop its demo route

## [2026-12-09] - No version updates

### Features

- (desktop) connect Codex to the DoU engine
- (cli) connect the engine to the Codex CLI
- (desktop) connect Codex from the Claude page
- (desktop-tauri) connect Codex from the Agent tab

### Bug Fixes

- (cli) end the codex add failure before the removed note

### Refactor

- (cli) share binary candidates and probe codex with claude

## [2026-12-09] - root@0.186.0, @chatic/desktop-web@0.67.0

### Features

- (desktop) connect Claude from the Electron settings
- (desktop) answer the Claude page from the dou engine
- (desktop-web) connect Claude apps from settings
- (desktop-web) edit what Claude may read and post
- (desktop-web) show and delete what Claude did

### Bug Fixes

- (desktop) rebuild engine settings from checked fields

### Documentation

- (desktop-web) say when activity can name a room
- (adr) record the Electron Claude page decision

### Refactor

- (desktop) share the Claude page action and notice

### Other

- ci: (desktop) bake the engine server preset into mac builds

## [2026-12-09] - root@0.185.0, @chatic/web@0.107.0

### Features

- (web) cloud access key screens

### Bug Fixes

- (web) add ko plural keys to match en
- (web) keep saved app access when editing a cloud key

### Refactor

- (web) keep only the access choices the backend can serve

## [2026-12-09] - root@0.184.1, @chatic/web@0.106.1

### Bug Fixes

- (web) draw the room files audio cell in the same neutral tile as the others

## [2026-12-09] - No version updates

### Bug Fixes

- (web/navigation) stop the room and thread back arrows from stepping out of the app
- (web/channels) bring a room back to the row the reader left, not a bare offset

## [2026-12-09] - root@0.184.0, @chatic/desktop-web@0.66.0

### Features

- (desktop) keep the session plain keys in the device vault
- (desktop) start the dou engine on the device vault session
- (desktop) hand the session to the engine on the first hello
- (desktop-web) mirror the engine session the shell offers
- (desktop) register the engine MCP server with Claude Code

### Bug Fixes

- (desktop) drop a vault answer for an engine that exited

### Documentation

- (adr) record the Electron engine session decision

### Refactor

- (desktop) send each engine request line once

### Other

- test: (desktop) add an upgrade check on a throwaway home

## [2026-12-09] - No version updates

### Features

- (desktop-web,config) open dou studio from the sign-in hand-off

## [2026-12-08] - No version updates

### Features

- (design-system,desktop-web) open every webhook card in the builder

## [2026-12-08] - No version updates

### Features

- (design-system,desktop-web,web) show set-up on builder card links

### Bug Fixes

- (design-system,desktop-web,web) open, not set up, on builder links

## [2026-12-08] - root@0.183.0, @chatic/desktop-web@0.65.0

### Features

- (desktop-web) show read positions in the thread panel (ADR-0410)

## [2026-12-08] - No version updates

### Bug Fixes

- (mobile,desktop,mini-app-host) keep an external site's sub view on the https sites it reaches

## [2026-12-08] - root@0.182.0, @chatic/web@0.106.0

### Features

- (web,config) show the rich composer to everyone, without a lab switch (ADR-0406)
- (web) draw lists and styles in the composer behind a lab switch (ADR-0406)
- (config) register the feature.richComposer lab switch
- (design-system,desktop-web) share the composer markdown rules from chat-core

### Other

- test: (web-e2e) take the composer's placeholder shift into the android room baselines

## [2026-12-08] - No version updates

### Bug Fixes

- (invite) resume the accept safely after sign-in and stop paired sessions

## [2026-12-08] - No version updates

### Features

- (invite) offer sign-in first on the cloud invite confirm

## [2026-12-08] - No version updates

### Bug Fixes

- (auth) send a prefilled sheet's first code as a dry run in dev builds

## [2026-12-08] - No version updates

### Other

- build: (deps) bump chatic-sockets-lib to 0.10.0 for a longer idle cap

## [2026-12-08] - No version updates

### Other

- ci: (deploy) drop admin from the manual force-deploy workflow
- ci: (deploy) drop landing from the manual force-deploy workflow

## [2026-12-08] - root@0.181.2, @chatic/web@0.105.2

### Bug Fixes

- (web) offer the dev code bypass on the invite-accept phone check

## [2026-12-08] - No version updates

### Features

- (web/debug) issue a dou home 1:1 or cloud invite to a fictional number in one tap

### Refactor

- (web/debug) let the config registry decide where quick invite may be on

## [2026-12-08] - root@0.181.1, @chatic/web@0.105.1

### Bug Fixes

- (web) say the sign-in expired when the shell reports a stale start
- (desktop-tauri) tell the page when a returning sign-in link finds its start gone

## [2026-12-08] - No version updates

### Bug Fixes

- (data) fill the invite last4 from the phone for cloud invites

## [2026-12-08] - root@0.181.0, @chatic/web@0.105.0, @chatic/landing@0.20.2, @chatic/desktop-web@0.64.0

### Features

- (desktop-web) hide saved clouds when signed out and label the cloud opened by qr
- (web) keep logout to the account and ask to sign in before a hidden cloud opens
- (auth) tell the two save conflicts apart and answer links into hidden clouds
- (desktop-web) check the invited phone and mark device-only clouds
- (sdk) carry the saved account on the cloud row
- (web) join the server and device cloud lists in the cloud sheet
- (web) save clouds joined without signing in to the account
- (web) check the invited phone before a cloud invite is accepted
- (auth) add the guest cloud save flow and expose both flows to pages
- (config) add the invite phone check and guest cloud save flags
- (auth) add the invite accept flow with phone verification
- (auth) add invite accept tokens, link-guest and the joined cloud list

### Documentation

- (auth) fold the cloud invite and save records into one adr
- (auth) record the cloud invite phone check and guest cloud save

### Other

- test: type the invite login fake and the e2e shell in the cloud access tests
- test: (web-e2e) cover the phone step of a cloud invite and the clouds joined without sign-in
- test: (web) name the cloud access scenarios each test covers
- test: (config) cover each on and off combination of the cloud access flags
- test: (web) type the verified invite fixture as invite info
- build: (deps) raise the backend type package to 5.26.1205

## [2026-12-07] - No version updates

### Features

- (desktop-tauri) open one window with a studio panel (ADR-0403)

### Documentation

- (cli,agent-tools) say the ask and unread methods have no app client

### Other

- ci: (desktop-tauri) name the studio agent tab in the sidecar build note

## [2026-12-07] - No version updates

### Features

- (cli) add an engine network switch and socket event methods
- (agent-tools) add a socket_events read tool over a body-free socket log

## [2026-12-07] - No version updates

### Bug Fixes

- (auth) drop a cloud's cached tokens when its socket is signed out

## [2026-12-07] - No version updates

### Features

- (cli) add dou/cloud/switch and dou/site/switch socket methods

### Bug Fixes

- (cli) list the account's cloud catalog in dou clouds
- (auth) forget the guest's clouds when a pairing signs in another user

## [2026-12-07] - No version updates

### Features

- (desktop-tauri) turn on log out only when the engine and its confirmation are there
- (desktop-tauri) put the account card first on the connection tab
- (cli) report the account email and the Agent window's device name in dou/status
- (desktop-tauri) pair as DoU Agent from the Agent window's connect account
- (cli,host-node) name the pairing "<computer> · DoU Agent" when the Agent window asks
- (desktop-tauri) start as the device guest, not on a login screen
- (cli) sign the device guest in on dou/session/guest and report guest in dou/status
- (runtime) hold the session for the device guest too, not only an account

## [2026-12-07] - No version updates

### Chores

- (chatic-apps-sdk,chatic-apps-devtools) release sdk 0.3.1 and devtools 0.2.0

## [2026-12-07] - No version updates

### Features

- (chatic-apps-devtools) add init, which makes a starting project that passes verify

### Documentation

- (chatic-apps-sdk) guide a first-time author from setup to a server decision

## [2026-12-07] - No version updates

### Features

- (desktop) show the sign-in QR in the DoU window
- (desktop) the DoU window signs in the engine itself while it is signed out
- (desktop) the DoU window uses the dou engine's session

### Bug Fixes

- (desktop-tauri) offer sign-in again after a sign-out
- (runtime-node) count a phone-approved device as signed in
- (desktop) give the web and the engine one device id per profile
- (runtime) keep the guest session a pairing starts with out of the hold

## [2026-12-04] - No version updates

### Features

- (web,design-system) widen the column in the desktop window and centre sheets there

## [2026-12-04] - root@0.180.0, @chatic/web@0.104.0

### Features

- (web) hold dropped and pasted files above the composer
- (web) attach files dropped or pasted into a chat room

### Documentation

- (desktop-tauri) say a dropped file waits above the composer

## [2026-12-02] - No version updates

### Features

- (cli) change access from the chat with settings_update (ADR-0398)

## [2026-12-02] - No version updates

### Bug Fixes

- (agent-tools) list rooms from the channel sync the app uses

## [2026-12-02] - No version updates

### Features

- (cli) name the CLI device after the computer
- (cli) keep a post approval once the person grants it (ADR-0397)
- (plugins) connect dou through dou setup and explain chat-confirmed posts (0.1.3)
- (cli) open reads, confirm posts in the chat, push events and add dou setup (ADR-0397)

### Bug Fixes

- (cli) hide the punycode warning and keep dou stop stopped
- (agent-tools) deliver every message between two updates, not only the newest
- (cli) name the dou CLI device instead of showing an unknown device
- (agent-tools) read every room page and sync each watched room

### Documentation

- (cli) add a quick start and cautions, and cautions to the dou guide skill

## [2026-12-01] - No version updates

### Features

- (chat) nest composer list items with Tab
- (chat) compose bulleted and numbered lists on desktop
- (chat) read markdown list lines in messages

### Bug Fixes

- (chat) address the list review points

### Documentation

- (adr) move the message list ADR to 0396

### Refactor

- (chat) handle list Tab in the key-down handler
- (chat) tidy the composer list helpers

## [2026-12-01] - No version updates

### Refactor

- (desktop-web/auth) remove the command-line loopback return from the hand-off page
- (cli) remove google sign-in from dou login

## [2026-12-01] - No version updates

### Features

- (cli,agent-tools,desktop-tauri) background service, session commands and Claude connect
- (cli,agent-tools,desktop-tauri) split read and write rooms, scope them, add dou rooms
- (cli) add dou login with a method menu and a terminal QR of the pairing code
- (cli,desktop-tauri) bake public endpoint presets and keep one profile per stage

### Documentation

- (adr) record the decisions behind connecting DoU to an agent from the app or the cli

## [2026-12-01] - No version updates

### Documentation

- (libs) mark the libs restructure ADRs implemented

## [2026-12-01] - No version updates

### Features

- (desktop-web/auth) return an oauth code to a command line over loopback

## [2026-12-01] - No version updates

### Bug Fixes

- (web,desktop-web) open the room, not the thread, from a list row that prints a reply

## [2026-12-01] - No version updates

### Refactor

- (bridge) import the bridge packages and the logger instead of @chatic/bridges

## [2026-12-01] - No version updates

### Refactor

- (cli,desktop-tauri) rename apps/dou-cli to apps/cli and the engine executable to dou

### Other

- style: (desktop-tauri) keep the shorter executable_name on one line for rustfmt

## [2026-12-01] - No version updates

### Refactor

- (data) import the four data packages instead of the @chatic/data entry

## [2026-12-01] - No version updates

### Refactor

- (libs) import checkout and storage packages instead of their old entries

## [2026-12-01] - No version updates

### Bug Fixes

- (auth,session,runtime) hold a cloud the relay refuses to delegate for a day, not forever

## [2026-12-01] - No version updates

### Refactor

- (runtime) import the runtime entries instead of runtime-core and runtime-client

## [2026-12-01] - root@0.179.1, @chatic/landing@0.20.1

### Bug Fixes

- (landing) answer unknown paths with 404 and tidy search signals

## [2026-12-01] - No version updates

### Refactor

- (libs) move fake-shell and the mini-app packages into their families
- (libs) move runtime packages into libs/runtime
- (libs) move core packages into libs/core
- (libs) move foundation packages into libs/foundation

### Other

- build: (libs) keep the moved packages in the yarn workspaces

## [2026-11-30] - root@0.179.0, @chatic/landing@0.20.0

### Features

- (landing) prerender pages for search engines and answer engines

## [2026-11-30] - root@0.178.0, @chatic/desktop-web@0.63.0

### Features

- (desktop-web) draw Mermaid diagrams in the HTML file preview

## [2026-11-30] - No version updates

### Refactor

- (features) move composer drafts and sidebar preferences into each app

### Chores

- (ratchet) key the moved pinned-channels spec where git pairs its rename

## [2026-11-30] - No version updates

### Bug Fixes

- (build) declare @testing-library/user-event, which only storybook pulled in

### Refactor

- (design-system) remove the mobile Storybook and its stories
- (design-system) replace @chatic/web-ui-kit with direct design-system imports

## [2026-11-30] - root@0.177.1, @chatic/web@0.103.1, @chatic/landing@0.19.6, @chatic/desktop-web@0.62.1

### Features

- (desktop-tauri) sign in through schemes of its own
- (desktop-tauri) open the room when an OS notification is clicked
- (desktop-tauri) hand the sidecar push to the web or the OS
- (dou-cli) forward FCM tokens and pushes to the shell
- (desktop-tauri) build unsigned dmg and NSIS installers
- (desktop-tauri) supervise the dou-cli sidecar and pipe MCP to it
- (dou-cli) exit with the parent pipe and build a single-executable sidecar
- (desktop-tauri) mini-app sub WebView parity and --mini-app
- (desktop-tauri) capture crate, dou-shellctl and harness docs
- (desktop-tauri) wire profile, app source, logs and shell.sock
- (desktop-tauri) add tray, shortcut, agent state push, updater env
- (desktop-tauri) load the web directly with an offline fallback
- (desktop-tauri) answer OAuthLogin and FetchUrlMetadata in the Tauri shell
- (desktop-tauri) update the app from a signed feed and stop the smoke app on Windows
- (desktop-tauri) open mini-app pages in a window of their own
- (desktop-tauri) show OS notifications for the web's ShowNotification
- (desktop-tauri) bundle the macOS app with the dou-mcp launcher beside it
- (desktop-tauri) run the Rust engine and MCP in the app with an Agent window
- (desktop-tauri) keep the web session in an encrypted vault
- (desktop-tauri) answer the web bridge from Rust
- (desktop-tauri) scaffold the Tauri shell that loads the deployed web
- (desktop-native) add serve, mcp, owner and perm commands
- (desktop-native) add auth, pairing, socket client and CLI
- (desktop-native) add the HTTP signer, request builder and client
- (desktop-native) add the Rust workspace, CI and the signing vectors

### Bug Fixes

- (desktop-tauri) read the Electron updater handlers from libs/host
- (dou-cli) keep serving MCP when the push start throws
- (desktop-tauri) register only the deep link scheme of the stage
- (desktop-tauri) keep running when the last window closes
- (desktop-tauri) let the bundled dou-cli sidecar allocate JIT memory
- (desktop-tauri) keep a release main window on the DoU web
- (dou-cli) start the session and socket slots when serving
- (desktop-tauri) gate the unix-only sink test helper
- (dou-cli) bundle the sidecar as CommonJS
- (dou-cli) run npx through node on Windows in the sidecar build
- (desktop-tauri) pin the sidecar source, match web address to stage
- (desktop-tauri) keep draining sidecar output that is not UTF-8
- (desktop-tauri) real context for mini-app pages, add host docs
- (desktop-tauri) tighten an old profile folder and test the line cap
- (desktop-tauri) address review findings on the shell harness
- (desktop-tauri) reopen a closed main window from tray and shortcut
- (desktop-tauri) cap bridge messages, narrow sub-webview and CSP
- (desktop-native) gate the cli like MCP and cap the control server
- (unfurl) refuse more IPv6 and IPv4 special ranges and test the resolver wiring
- (desktop-tauri) refuse private resolved addresses and keep the sign-in start on a stray link
- (desktop-tauri) keep the cloud choice in the Agent window and switch cloud by restarting
- (desktop-native) follow the outbox to its new home in libs/runtime
- (desktop-tauri) keep the update state recoverable after a failed install
- (desktop-tauri) tie each mini-app window to its own view id
- (desktop-tauri) pin the approve-page script to the installed origin and test the cloud id check
- (desktop-tauri) deliver bridge replies only to the web origin and keep the session until a new pairing lands
- (desktop-tauri) point the engine at the live relay and log pairing failures
- (desktop-native) keep the repo lint gate off the Rust project
- (desktop-native) bind control sockets inside a private directory
- (desktop-native) act on review findings for control, socket and MCP
- (desktop-native) keep the Rust targets out of the repo-wide gate

### Documentation

- (adr) match the desktop v2 records to what develop gets
- (adr) record that desktop v2 receives FCM in the sidecar
- (desktop-tauri) end the agent and shell docs with a newline
- (adr) mark ADR-0384 and engine README as amended by 0387
- (adr) note the shell still depends on frozen crates
- (adr) desktop v2 runs the TS runtime in Node, Rust is the shell
- (desktop-tauri) drop the bench script header comment
- (desktop-tauri) index bench scripts, never kill foreign processes
- (desktop) document csp build for custom web url, fix newlines
- (desktop-tauri) measure the Tauri shell against Electron
- (adr) record the desktop native decisions 1, 2, 8 and 22

### Refactor

- share the dou-cli build options and the notification text clip
- (push-desktop) take the Electron hooks from an injected host
- (desktop-native) move serve into a dou-app crate for embedding

### Chores

- (desktop-native) remove the parked Rust engine
- (desktop-tauri) park shell harness modules before wiring

### Other

- ci: (desktop-tauri) build the installers when a sidecar library changes
- ci: (desktop-tauri) bake the FCM values into the sidecar build
- ci: (desktop-tauri) check the sidecar inside the built dmg
- ci: (desktop) restore caches on pull requests and save them only outside them
- test: (desktop-tauri) smoke the reviewed-only sub-webview scope
- ci: (desktop-tauri) build the dou-cli sidecar from the same checkout
- test: (dou-cli) cover starting the session and sockets for serve
- ci: (desktop-tauri) point the sidecar source at the fixed dou-cli
- test: (desktop-tauri) guard origin and command drift, wire updater env
- style: (desktop-tauri) satisfy the curly rule in the check script and the agent window
- ci: (desktop-tauri) build and smoke the shell on macOS and Windows
- style: (desktop-native) end project.json with a newline
- test: (desktop-native) pin the private-directory check for sockets

## [2026-11-30] - No version updates

### Bug Fixes

- (data) drop a device.sync signal instead of throwing on a closed socket

## [2026-11-30] - No version updates

### Bug Fixes

- (ratchet) let a folder key follow the files moved out of it

### Refactor

- (design-system) move block-kit to design-system/chat/core

### Other

- test: (design-system) type check the chat core specs

## [2026-11-30] - No version updates

### Bug Fixes

- (agent-tools) fail closed to tier off without settings

## [2026-11-30] - root@0.177.0, @chatic/desktop-web@0.62.0

### Features

- (desktop-web) open the Tauri app from the sign-in hand-off

### Other

- test: (desktop-web) cover the app link and split the failure case

## [2026-11-30] - No version updates

### Refactor

- (shared) dissolve @chatic/shared into its owning packages

## [2026-11-30] - No version updates

### Refactor

- (data,runtime) name a chat gap in the domain model, not in runtime-react

## [2026-11-30] - No version updates

### Refactor

- (runtime,desktop-web) build the desktop room on the shared useChatFeed core

## [2026-11-30] - root@0.176.2, @chatic/desktop-web@0.61.4

### Bug Fixes

- (desktop-web) wait for the socket to verify before asking for an older page

## [2026-11-30] - No version updates

### Documentation

- (design-system) name @chatic/design-system-primitives in the remaining docs

### Refactor

- (design-system) move @chatic/ui-kit to @chatic/design-system-primitives

## [2026-11-30] - No version updates

### Refactor

- (runtime,web/channels) move the room feed into runtime-react as useChatFeed

## [2026-11-30] - No version updates

### Bug Fixes

- (web/channels) keep a cold room loading until its first page, and offer a retry when it fails

### Other

- test: (web-e2e) map the refused-first-page chaos scenario to the channels feature

## [2026-11-30] - No version updates

### Refactor

- (db) remove the @chatic/db root entry

## [2026-11-30] - No version updates

### Refactor

- (composer-drafts,web,desktop-web) keep composer drafts in one shared store

## [2026-11-30] - No version updates

### Refactor

- (design-system) move @chatic/theme to @chatic/design-system-theme

## [2026-11-30] - No version updates

### Refactor

- (runtime,web,desktop-web,admin) wake the sockets through one runtime hook

## [2026-11-30] - No version updates

### Refactor

- (runtime-react) lift useUpdatePlace into runtime.data
- (design-system) share useInviteCountdown across web and desktop-web

### Chores

- (ratchet) drop baseline entries of the removed countdown copies

## [2026-11-29] - No version updates

### Refactor

- (runtime-react) lift useMyProfile, useCloudSessionCatalog and useStartDm into runtime.data

## [2026-11-29] - No version updates

### Bug Fixes

- (runtime-react) send a chat row once when its retry is repeated in flight

## [2026-11-29] - No version updates

### Refactor

- (runtime-react) align useChannelMutations and lift it into runtime.data

## [2026-11-29] - No version updates

### Refactor

- (runtime-react) align useChatMutations and lift it into runtime.data

## [2026-11-29] - No version updates

### Documentation

- (runtime) name every guarded write and the current symbol count

### Refactor

- (runtime-react) lift the switch guard into runtime.data.useSwitchGuard

## [2026-11-29] - root@0.176.1, @chatic/desktop-web@0.61.3

### Refactor

- (desktop-web) mount the toaster wrapper from runtime
- (design-system) move desktop screen blocks into patterns-desktop

## [2026-11-29] - No version updates

### Refactor

- (format) move desktop-web date and invite-phone helpers into @chatic/format

## [2026-11-29] - No version updates

### Refactor

- (host-desktop) move the app language rule into host-desktop

## [2026-11-28] - No version updates

### Refactor

- (host-desktop) move the permission rule into host-desktop

## [2026-11-28] - No version updates

### Refactor

- (shared) split @chatic/shared into format, preferences and family packages

## [2026-11-28] - No version updates

### Refactor

- (runtime-react) lift useCreatePlace into runtime.data

## [2026-11-28] - No version updates

### Refactor

- (bridge-messages) split the cache model and both message maps by area

## [2026-11-28] - No version updates

### Refactor

- (host-desktop) move launch at login into @chatic/host-desktop

## [2026-11-28] - No version updates

### Refactor

- (design-system) move desktop ui parts into components-desktop

## [2026-11-28] - No version updates

### Refactor

- (runtime,config) rename the runtime port key cache to db

## [2026-11-28] - No version updates

### Refactor

- (host-desktop) move the download rules out of the desktop app

## [2026-11-28] - No version updates

### Refactor

- (runtime) move the session hooks' caching rules into the headless runtime

## [2026-11-28] - No version updates

### Refactor

- (bridges) split into bridge-client and bridge-host packages

## [2026-11-28] - No version updates

### Refactor

- (mobile,db) move the app sqlite schema and cache services into @chatic/db-sqlite

## [2026-11-28] - No version updates

### Refactor

- (host) move the desktop link preview fetch into libs/host/desktop

## [2026-11-28] - No version updates

### Refactor

- (mini-app-host) move the desktop sub window decisions into the library

## [2026-11-28] - No version updates

### Refactor

- (mobile,storage) move mmkv and keychain storage into @chatic/storage-mmkv and -keychain

## [2026-11-28] - No version updates

### Refactor

- (libs) split web-checkout into subscription rules and checkout-web

### Other

- test: (subscription) compile import.meta through the shared jest transformer

## [2026-11-28] - No version updates

### Bug Fixes

- (web/channels) keep a reader who scrolled up from being pinned back on room entry

## [2026-11-28] - No version updates

### Refactor

- (storage) move the desktop device vault into storage-safe-storage

### Other

- test: (storage) keep safe-storage out of the storage jest run

## [2026-11-28] - No version updates

### Refactor

- (host) move desktop-web host adapters to host-web-desktop-shell

## [2026-11-28] - No version updates

### Refactor

- (mini-app) move the mini app rules into mini-app/protocol and mini-app/host

## [2026-11-27] - No version updates

### Features

- (agent-tools) MCP tool registry and permission gate in TypeScript
- (agent-tools) add MCP tool registry and permission gate (WIP)
- (agent-tools) add runtime backend adapter and module docs

### Bug Fixes

- (agent-tools) gate events by room and meter every read
- (agent-tools) harden subscribe and event waits

## [2026-11-27] - No version updates

### Chores

- (tsconfig) commit the nx sync result for project references

## [2026-11-27] - No version updates

### Features

- (host-node,dou-cli) sign a Node process in by device pairing
- (dou-cli) add Node CLI with pair, whoami, clouds and serve commands
- (host-node) request device pairing from Node and document sign-in
- (dou-cli) load stage endpoints from --env-file and end pair on stop signal

### Chores

- (host-node) add pairNode for Node device pairing (WIP)

## [2026-11-27] - No version updates

### Refactor

- (db) split @chatic/db into the db family and name the db port

## [2026-11-27] - No version updates

### Refactor

- (storage) split @chatic/storage into the storage family packages

### Other

- test: (storage) map the storage family names in the host-mobile jest config
- test: (storage) map the storage family names in the host and shared jest configs

## [2026-11-27] - No version updates

### Refactor

- (mobile,host-mobile) move the shell's device capabilities into @chatic/host-mobile

## [2026-11-27] - No version updates

### Refactor

- (host) move the web host port implementations into host/web

## [2026-11-27] - No version updates

### Refactor

- (design-system,web-ui-kit) move the mobile components into design-system packages

## [2026-11-27] - No version updates

### Refactor

- (runtime-web) split shell delegation into runtime-hybrid-web

## [2026-11-27] - No version updates

### Bug Fixes

- (runtime-node,db-memory) map the data packages that moved under libs/data in jest

## [2026-11-27] - root@0.176.0, @chatic/web@0.103.0

### Features

- (web) print a thread reply on the home row and open its thread

## [2026-11-27] - No version updates

### Refactor

- (data) split @chatic/data into model, api, local and repositories packages

## [2026-11-27] - No version updates

### Features

- (runtime-node) boot the headless runtime in node on new adapter libs

## [2026-11-27] - No version updates

### Refactor

- (push-desktop,desktop) move the electron fcm client into libs/push/desktop

## [2026-11-26] - No version updates

### Refactor

- (runtime) start a runtime from the modules it names

## [2026-11-26] - No version updates

### Refactor

- (checkout-store,push-mobile,sign-in-mobile,mobile) move the native sdk services into libs

## [2026-11-26] - No version updates

### Refactor

- (design-system,web,desktop-web,web-ui-kit) fold the token sets into design-system packages

## [2026-11-26] - No version updates

### Refactor

- (runtime,runtime-core,runtime-client) fold the engine and the client into @chatic/runtime

## [2026-11-25] - root@0.175.2, @chatic/desktop-web@0.61.2

### Bug Fixes

- (desktop-web) land a room's feed where it opens and keep it there

## [2026-11-25] - No version updates

### Refactor

- (runtime) move the react code into @chatic/runtime-react

## [2026-11-25] - No version updates

### Bug Fixes

- (ratchet) count a nested project's test files against that project

### Refactor

- (runtime) import the runtime from @chatic/runtime-react in the react apps

## [2026-11-25] - No version updates

### Refactor

- (ports) collect the runtime and host port contracts in @chatic/ports

## [2026-11-25] - No version updates

### Refactor

- (desktop-web,ui-kit) import the ui kit through its entry, not its folders

## [2026-11-25] - No version updates

### Refactor

- (config) tag every project on layer, platform and formfactor axes

## [2026-11-24] - No version updates

### Features

- (shell-adapter,web) pick checkout and host choices on the shell's panel (ADR-0374)

## [2026-11-24] - root@0.175.1, @chatic/desktop-web@0.61.1

### Bug Fixes

- (desktop-web) copy messages as [time] author: text lines
- (desktop-web) copy a message selection in KakaoTalk's shape
- (desktop-web) bracket the time and mark the author in copied lines

## [2026-11-24] - No version updates

### Features

- (data) read and write mini apps over the connected cloud's socket

### Chores

- (ratchet) drop the deleted mini app http spec from the source baseline

## [2026-11-24] - root@0.175.0, @chatic/desktop-web@0.61.0

### Features

- (desktop-web) copy a selection across messages as a transcript

## [2026-11-24] - No version updates

### Bug Fixes

- (runtime) skip delegate-cloud for clouds that are not active

## [2026-11-24] - root@0.174.0, @chatic/web@0.102.0

### Features

- (web) switch the checkout adapter and its sandbox from the debug settings
- (web) sell any web checkout in the app, and stop framing the website in the shell
- (web) sell the shell's web checkout on an in-app screen through a shared checkout library
- (shell-adapter) pick checkout and sandbox in the virtual shell and keep its web checkout in-app

### Other

- test: (web-e2e) expect the in-app checkout where a browser tab used to leave for the website

## [2026-11-24] - No version updates

### Bug Fixes

- (web/subscription) offer this store again once a website subscription has lapsed

## [2026-11-24] - No version updates

### Bug Fixes

- (shared) refuse overlong utf-8 forms and surrogate halves in invite links

### Other

- test: (data,runtime-core,bridges,shared) add fast-check property tests

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from web channels utils and lib

## [2026-11-23] - root@0.173.2, @chatic/web@0.101.1

### Documentation

- (web) list the boot, adapter, build and storage docs once in the shell and state indexes

### Chores

- (comments) remove comments from the rest of apps/web

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from web channels components and pages

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from web invite and debug

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from the rest of desktop-web

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from web hooks and runtime

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from web channels hooks and stores

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from desktop-web shared

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from libs/web-ui-kit

## [2026-11-23] - No version updates

### Bug Fixes

- (test) compile import.meta and fail on what jsdom cannot do in jest

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from bridge-messages and desktop

## [2026-11-23] - root@0.173.1, @chatic/desktop-web@0.60.8

### Bug Fixes

- (desktop-web) save documents' "download all" as one zip

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from libs/auth

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from apps/landing

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from runtime-web, bridges and shared

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from session, http and sync

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from block-kit, db, config and block-kit-builder

## [2026-11-23] - No version updates

### Chores

- (comments) remove comments from the small libs and shell-adapter

## [2026-11-23] - root@0.173.0, @chatic/web@0.101.0

### Features

- (web) show the stores this run uses in the debug storage and db screens

## [2026-11-20] - root@0.172.1, @chatic/desktop-web@0.60.7

### Bug Fixes

- (desktop-web) send typed text as the caption of the files' message

## [2026-11-20] - root@0.172.0, @chatic/web@0.100.0

### Features

- (web) list the mini app games in the lab's mini apps card, not among the switches

## [2026-11-20] - No version updates

### Features

- (mobile,admin,bridge-messages) record a restarted js context as a restart, not a cold boot
- (mobile,runtime-core,runtime-web,bridges) say in the offer when the runtime already holds the session

### Other

- test: (runtime-core) show the paired-cloud check crossing the bridge on a launch the runtime owns

## [2026-11-20] - root@0.171.0, @chatic/web@0.99.0

### Features

- (web) close the soft keyboard on a tap on empty space, on every screen

### Bug Fixes

- (web,ui-kit,web-ui-kit) keep docked footers and centred cards above the inset and keyboard

## [2026-11-20] - No version updates

### Features

- (web,config,web-ui-kit) add a mini app tab on the cloud's server list, in dev builds only

### Other

- test: (web-e2e) expect the mini app tab in the boot splash tab check

## [2026-11-20] - No version updates

### Features

- (http,data,runtime) read and write a cloud's mini app list on the relay, not only its one link

### Bug Fixes

- (http) send the mini app delete with the empty body it is signed with

## [2026-11-20] - No version updates

### Bug Fixes

- (web,mobile,bridges) the page alone decides android back, not the webview history (ADR-0362)

## [2026-11-20] - root@0.170.0, @chatic/web@0.98.0

### Features

- (web) list closer word in the lab beside raise dou

## [2026-11-20] - No version updates

### Features

- (web,perf,admin) measure where chat image loads spend their time

## [2026-11-19] - root@0.169.0, @chatic/web@0.97.0

### Features

- (web) set a cloud's recovery email only from cloud management, not on add or entry (ADR-0360)

## [2026-11-19] - No version updates

### Chores

- (chatic-apps-devtools) release 0.1.0 with the sdk
- (chatic-apps-sdk) release 0.3.0

## [2026-11-19] - root@0.168.10, @chatic/web@0.96.5, @chatic/landing@0.19.5, @chatic/desktop-web@0.60.6

### Documentation

- describe every host port's members and record ADR-0359

### Refactor

- (desktop-web) call the media, files, signIn and push members, not branch on kind
- (web) call the media, files, signIn and push members, not branch on kind or os
- (runtime-client,runtime-web,runtime) give media, files, signIn and push members

### Other

- build: (lint) report a kind or os read on every host port, not only three

## [2026-11-19] - root@0.168.9, @chatic/web@0.96.4

### Features

- (web-ui-kit) pinch and double-tap zoom in the document viewer

### Bug Fixes

- (web) offer share and save in the room file list's photo viewer

## [2026-11-19] - No version updates

### Features

- (chatic-apps-devtools) know chatReact, turn an immersive page, and open a mocked page
- (chatic-apps-sdk,mobile) type the reaction, and tell a page its display and safe area

## [2026-11-19] - No version updates

### Bug Fixes

- (runtime-web) read the 'app' and 'page' spellings installed phone apps still declare

## [2026-11-19] - root@0.168.8, @chatic/landing@0.19.4

### Bug Fixes

- (landing) sign in from the device guest every time, not the session left on the tab

## [2026-11-19] - No version updates

### Features

- (mobile,chatic-apps-sdk) hold a mini app to a cache budget, merge its events while hidden

## [2026-11-19] - No version updates

### Features

- (mobile,runtime-core,bridge-messages) let a mini app react to a message of its place

## [2026-11-19] - No version updates

### Bug Fixes

- (runtime-core,web) cross webhook on the bridge, not leave it off a native-owned session

## [2026-11-19] - No version updates

### Features

- (mobile,bridge-messages,chatic-apps-sdk) tell a mini app its display and safe area

### Documentation

- (adr) renumber the display context decision to ADR-0358, as 0355 is taken

## [2026-11-19] - root@0.168.7, @chatic/web@0.96.3, @chatic/landing@0.19.3, @chatic/desktop-web@0.60.5

### Features

- (eslint-rules) refuse a read of a host port's kind outside the app's declaration

### Documentation

- describe the host ports' members and record ADR-0352

### Refactor

- (desktop-web) call the links, appShell and diagnostics members, not branch on kind
- (web) call the links, appShell and diagnostics members, not branch on kind
- (runtime-client,runtime-web,runtime) give links, appShell and diagnostics members

## [2026-11-19] - No version updates

### Features

- (chatic-apps-sdk) ship a skill that leads an author from an idea to a verified zip
- (chatic-apps-devtools) add bundle, the zip a page hands over, and say each fix once

## [2026-11-19] - root@0.168.6, @chatic/web@0.96.2

### Bug Fixes

- (web) save through the share sheet on ios, not a blob download

## [2026-11-19] - No version updates

### Features

- (web,web-ui-kit) preview pdfs in a browser tab and save and share from the viewers (ADR-0353)

## [2026-11-19] - No version updates

### Features

- (chatic-apps-devtools) add verify, one plain-language command for authors
- (chatic-apps-devtools,chatic-apps-example,mobile) check and try a mini-app before handover

### Bug Fixes

- (chatic-apps-devtools) expect a reaction to a cloud change only from a page with a stream open

### Documentation

- (chatic-apps-devtools) ship the README in Korean too, held to the SDK's pairing check
- (adr) record that pages are checked by verify, not by an automated test here

### Refactor

- (chatic-apps-devtools) keep the reference mini-app outside this repository

## [2026-11-19] - No version updates

### Documentation

- (chatic-apps-sdk) correct the in-app trial steps from a device run

## [2026-11-19] - No version updates

### Documentation

- (agents) name the sdk's korean author docs as a language exception
- (chatic-apps-sdk) guide a page's own server and trying it in the app
- (chatic-apps-sdk,scripts) ship the sdk's author docs in korean beside english (ADR-0349)

## [2026-11-19] - root@0.168.5, @chatic/landing@0.19.2

### Bug Fixes

- (landing) ask the payer for an email the account lacks, not refuse checkout (ADR-0350)

## [2026-11-19] - root@0.168.4, @chatic/web@0.96.1, @chatic/desktop-web@0.60.4

### Features

- (runtime-client,runtime-web,config) declare host ports and the engine with the runtime

### Documentation

- (adr) every app starts from a declaration and its call part sees only the runtime (ADR-0346)
- (runtime,config,eslint) point docs and lint at the declarations, not publishHostPorts

### Refactor

- (desktop-web) read the image address refresh's runtime from the facade
- (host,runtime-web,runtime-mobile,eslint) delete @chatic/host and hold the parts by tags
- (mobile) assemble the native runtime from a declaration, with the owner logged
- (landing,admin) declare landing's runtime and import both apps' runtime from the facade
- (desktop-web) start the runtime from a declaration and import it only from the facade
- (web) start the runtime from a browser or hybrid declaration, not hand wiring
- (web,desktop-web,admin,landing) import the runtime as @chatic/runtime, not app-runtime
- (runtime,runtime-client,runtime-web,host) rename app-runtime to runtime, the facade

## [2026-11-18] - No version updates

### Features

- (mobile,runtime-core,chatic-apps-sdk) hold a mini app's reads to the place its view opened on

### Bug Fixes

- (mobile) read home as the cloud default on the relay's place, as the session reports it

## [2026-11-18] - No version updates

### Features

- (mobile,chatic-apps-sdk) answer mini apps on home too, and read place profiles by member

### Bug Fixes

- (mobile) read home as the cloud default on the relay's place, as the session reports it
- (mobile,runtime-core) close the runtime to old android webview frames and other clouds' cache

### Documentation

- (adr) renumber the frame gate adr to 0345, 0341 is taken by the sdk's typed runtime

## [2026-11-18] - root@0.168.3, @chatic/desktop-web@0.60.3

### Bug Fixes

- (desktop-web) refresh an expired image address, not a broken tile
- (desktop-web) refresh expired addresses beyond the feed tile

## [2026-11-18] - No version updates

### Features

- (chatic-apps-sdk,mobile) type the mini app runtime by the app's own names (ADR-0341)

### Documentation

- (chatic-apps-sdk,adr) say what the types catch, and mark adr-0320's sdk decision superseded

### Refactor

- (chatic-apps-sdk,mobile) name the page api apps.data, not apps.runtime

## [2026-11-18] - No version updates

### Features

- (web-ui-kit,web/home) fold place chips to their icon, unfold only the current one

## [2026-11-18] - root@0.168.2, @chatic/desktop-web@0.60.2

### Bug Fixes

- (desktop-web) show the server's reason in a failed switch toast

## [2026-11-18] - No version updates

### Features

- (config) add port choice keys and an isInitialized read

### Documentation

- (adr) each app declares its runtime and libraries never choose (ADR-0343)

### Refactor

- (admin) start the runtime from a declaration, not createWebRuntime
- (runtime-web,runtime-mobile) build each port on its own and offer adapter values
- (app-runtime,runtime-client) move the core side into runtime-client and add the declaration

## [2026-11-18] - root@0.168.1, @chatic/desktop-web@0.60.1

### Bug Fixes

- (desktop-web) show the shortcut hints after 300 ms

## [2026-11-18] - root@0.168.0, @chatic/desktop-web@0.60.0

### Features

- (desktop-web) show the shortcuts a held modifier starts

## [2026-11-18] - No version updates

### Features

- (desktop-web,desktop) step back and forward through visited rooms

## [2026-11-18] - No version updates

### Features

- (desktop-web,desktop) go back with Mod+[, mouse, swipe and menu

## [2026-11-18] - No version updates

### Refactor

- (host,web,desktop-web,mobile) name capability values shell and browser, not app and page

## [2026-11-18] - root@0.167.0, @chatic/web@0.96.0

### Features

- (web) record app icon changes and the icon in use as usage events

## [2026-11-17] - root@0.166.3, @chatic/desktop-web@0.59.2

### Bug Fixes

- (desktop-web) name search match senders by place nick

## [2026-11-17] - No version updates

### Features

- (mobile,desktop,shared) name sub webview displays titled, clean and immersive (ADR-0338)

## [2026-11-17] - No version updates

### Features

- (web/channels) open room settings straight from the header's ⋯, not a one-item menu

## [2026-11-17] - root@0.166.2, @chatic/web@0.95.1

### Bug Fixes

- (web) clear the bottom safe-area inset at the end of scrolling sub-pages

## [2026-11-17] - root@0.166.1, @chatic/desktop-web@0.59.1

### Features

- (web,desktop-web) move links, appShell, signIn, diagnostics and push onto ports (ADR-0324)
- (host) add the links, appShell, signIn, diagnostics and push ports (ADR-0324 v4)

### Other

- test: (desktop-web) drive the sender-name spec through the push port

## [2026-11-17] - No version updates

### Features

- (web/mypage) scroll the MY tab under a header like the other tabs, with haptics

## [2026-11-17] - No version updates

### Features

- (host,web) move files through the files port, not isNative() (ADR-0324)

## [2026-11-17] - No version updates

### Bug Fixes

- (web/home) show the home banners under the chat tabs, above the rooms
- (web/home) put the missing-profile banner under a cloud's place chips, not above them

## [2026-11-17] - No version updates

### Bug Fixes

- (web/channels) stop a room jump from reading the previous room's channel, joins and chats

## [2026-11-17] - No version updates

### Features

- (web/channels) open a room at my first unread message, below an unread divider
- (web-ui-kit) add the unread divider, a red label between light-red rules

### Bug Fixes

- (web/channels) land on the first unread message for real, below the header

### Chores

- (block-kit-builder) restore a spec file the merge's lint hook reformatted

## [2026-11-17] - No version updates

### Features

- (host,web) pick attachments through the media port, not isNative() (ADR-0324)

## [2026-11-17] - No version updates

### Bug Fixes

- (web/channels) hold an older page's retry wait for a scroll handled before the failure renders

## [2026-11-17] - No version updates

### Features

- (web/channels) show a group room's read receipt under my newest message only, with its readers
- (web-ui-kit) add a readers mode to the read receipt, with who read it

## [2026-11-17] - No version updates

### Features

- (web/channels) highlight a message jumped to as the design does, not as a flat tint
- (web-ui-kit) outline a light bubble in lime under a highlighted row

## [2026-11-17] - root@0.166.0, @chatic/web@0.95.0

### Features

- (web) slide android screens in and out like ios, not a 30px fade-through (ADR-0337)

## [2026-11-17] - No version updates

### Features

- (web/notifications) draw a reaction row as the design does, with my message as its body

## [2026-11-17] - root@0.165.0, @chatic/web@0.94.0

### Features

- (web) pin the home chat tabs under the header and step the inbox title down on scroll

## [2026-11-17] - No version updates

### Features

- (web/notifications) open the find-me sheet at its full height, not at its content's
- (web/notifications) count reactions to my messages in the find-me list, and rename it

## [2026-11-17] - root@0.164.0, @chatic/web@0.93.0

### Features

- (web) move android screens on a horizontal shared axis and animate its system back (ADR-0336)

### Bug Fixes

- (shared) capture a page transition's destination after it renders, not before

## [2026-11-17] - No version updates

### Features

- (mobile,desktop) declare the app's checkout to the web (ADR-0324)

## [2026-11-17] - No version updates

### Features

- (web/notifications) keep picks after mark-read and give the find-me sheet a selection mode
- (web-ui-kit) let the selection action bar sit in a sheet footer, not only fixed to the screen

## [2026-11-17] - No version updates

### Bug Fixes

- (web/notifications) show the author's profile photo in the inbox, not the default glyph

## [2026-11-17] - root@0.163.0, @chatic/desktop-web@0.59.0

### Features

- (desktop-web) open the cloud's one server mini app link from settings and the nav rail
- (data,http) read and save a cloud mini app link on the relay
- (desktop-web,shared) set one server mini app link from settings
- (desktop-web) open the mini app from the nav rail under DM

### Bug Fixes

- (desktop-web) read the mini app link fresh on every open

## [2026-11-17] - root@0.162.0, @chatic/web@0.92.0

### Features

- (web) manage channel webhooks from the room settings
- (data) add the channel webhook data layer
- (desktop-web) manage channel webhooks from the settings panel
- (web) manage channel webhooks from the room settings

## [2026-11-17] - root@0.161.3, @chatic/web@0.91.2

### Refactor

- (web) remove mock-only controls instead of drawing them disabled (ADR-0334)

## [2026-11-17] - No version updates

### Bug Fixes

- (web/subscription) say an email is already registered, not that the code failed to send

## [2026-11-17] - No version updates

### Bug Fixes

- (mobile) load the logout marker through a local module, not the runtime library
- (runtime-mobile,mobile) let the page own a launch whose vault holds no session (ADR-0332)

## [2026-11-17] - root@0.161.2, @chatic/landing@0.19.1

### Bug Fixes

- (landing) publish the server's web prices, not the app stores' (ADR-0333)

## [2026-11-17] - No version updates

### Bug Fixes

- (auth,web) restore a session no page moved into the vault, not the runtime's guest (ADR-0331)

## [2026-11-17] - root@0.161.1, @chatic/web@0.91.1

### Bug Fixes

- (web) stop fetching someone else's notes-to-self room after an account change

## [2026-11-17] - No version updates

### Features

- (host,web) sell through the checkout port, not isNative() and the platform global (ADR-0324)

## [2026-11-16] - No version updates

### Features

- (mobile,web,bridge-messages) start production on the app runtime, web names the default

## [2026-11-16] - root@0.161.0, @chatic/web@0.91.0

### Features

- (web/subscription) trialEligible and web-subscription refusal notice
- (web) trialEligible and web-subscription refusal notice

### Bug Fixes

- (web) keep restore cache refresh on web-active refusal

### Other

- test: (web) cover cache refresh before web-active refusal

## [2026-11-16] - root@0.160.0, @chatic/desktop-web@0.58.0

### Features

- (data,desktop-web) manage channel webhooks from the desktop channel settings
- (data) add the channel webhook data layer
- (desktop-web) manage channel webhooks from the settings panel

## [2026-11-16] - No version updates

### Features

- (data,desktop-web) accept csv, md, json, doc, xls, ppt uploads
- (data,desktop-web) accept csv, md, json, doc, xls, ppt uploads

### Bug Fixes

- (data) keep reading an OOXML name under a legacy Office type

## [2026-11-16] - root@0.159.2, @chatic/web@0.90.3

### Bug Fixes

- (web) land a back press on the notifications list where it was left, not at the top

## [2026-11-16] - root@0.159.1, @chatic/web@0.90.2

### Bug Fixes

- (web) open a mini app link tapped in a chat in the sub WebView, not the OS (ADR-0329)

## [2026-11-16] - No version updates

### Features

- (host,eslint-rules) add @chatic/host and lint host questions to the entry point (ADR-0324)

## [2026-11-16] - root@0.159.0, @chatic/landing@0.19.0

### Features

- (landing) open dollar billing on the server's dollar catalog, not the build (ADR-0327)

## [2026-11-16] - No version updates

### Refactor

- (bridges,web) build the host profile in bridges and remove device-utils (ADR-0324)

## [2026-11-16] - root@0.158.1, @chatic/web@0.90.1, @chatic/landing@0.18.4, @chatic/desktop-web@0.57.1

### Features

- (block-kit,web,desktop-web) draw a webhook card's source link last, not under its title
- (block-kit,web,desktop-web,block-kit-builder) badge and colour webhook cards from source$
- (block-kit,data,web,desktop-web) only a webhook send is a card, not a pasted payload (ADR-0253)
- (block-kit,desktop-web,block-kit-builder) draw desktop webhook cards to the desktop design

### Documentation

- (adr) name the branch ADR-0318 and ADR-0319 land on, now that it is #809's
- (desktop-web) say the webhook card sizes are at the default text size
- (adr) name the webhook-card ADR 0254 in its own heading, to match its file
- (adr) renumber the webhook-card ADR to 0254, since 0253 was taken on another branch

### Other

- build: bump @lemoncloud/chatic-socials-api to 5.26.1104 for the message source$ field
- build: (web,block-kit-builder) name libs/block-kit in the tailwind content, not only via the nx graph

## [2026-11-16] - No version updates

### Refactor

- (ui-kit) import cn through the @chatic/ui-kit barrel, not the @chatic/lib/utils alias

## [2026-11-16] - No version updates

### Features

- (mobile,runtime-core,chatic-apps-sdk) mini app reads its cloud and may send text (ADR-0325)

## [2026-11-16] - No version updates

### Documentation

- (block-kit,agents) add the block-kit readme and drop app and lib counts that went stale

## [2026-11-16] - No version updates

### Refactor

- (auth) fold @chatic/auth-sign into libs/auth as a leaf folder (ADR-0326)

## [2026-11-16] - root@0.158.0, @chatic/web@0.90.0

### Features

- (web) work the inbox out from the chat cache, not from captured snapshots (ADR-0321)
- (data) read what a chat row can tell an inbox, with no reader in mind (ADR-0321)

## [2026-11-16] - No version updates

### Features

- (mobile,web,bridge-messages) open the owner switch on production in debug mode (ADR-0322)

## [2026-11-16] - root@0.157.2, @chatic/web@0.89.1

### Features

- (web,data) keep the place's rooms in the chat cache on every route, not only on home (ADR-0321)

### Bug Fixes

- (web) cache 30 rows on catch-up again, not the room feed's 20

### Documentation

- (adr) compute the mobile inbox from the chat cache, not from snapshots (ADR-0321)

## [2026-11-16] - No version updates

### Bug Fixes

- (runtime-core) stream a write receipt across the bridge, not a promise JSON empties (ADR-0318)

## [2026-11-16] - root@0.157.1, @chatic/landing@0.18.3

### Bug Fixes

- (landing) list the plans in won where the build bills in won only

## [2026-11-16] - No version updates

### Features

- (runtime-core,mobile,chatic-apps-sdk) let a mini app read its own cloud, reads only (ADR-0320)

## [2026-11-16] - No version updates

### Bug Fixes

- (web-ui-kit,web) lay out the room files header as designed, not in a 44px slot

## [2026-11-16] - root@0.157.0, @chatic/web@0.89.0

### Features

- (web-ui-kit,web) centre the attach panel's entries when there are no recent photos
- (web) play room audio through one player, with a detail screen and a room file list
- (data,runtime-core) hand the room media reads through the chat repository
- (web-ui-kit) add the audio file and room file components

### Documentation

- (adr) record one room audio player, on-device waveforms and local hiding (ADR-0317)

### Other

- test: (web-e2e) cover the audio send sheet and a sent audio file's way through the room

## [2026-11-16] - No version updates

### Bug Fixes

- (app-runtime) withdraw the background clouds at the end of the task, not at once on unmount

## [2026-11-16] - No version updates

### Bug Fixes

- (web,web-e2e) stop asking google fonts for pretendard, a request that failed on every boot

## [2026-11-16] - No version updates

### Bug Fixes

- (auth,transport) leave a socket's first connect alone on the boot's own foreground report

## [2026-11-15] - No version updates

### Bug Fixes

- (app-runtime,web) keep background cloud sockets across a page reload, not drop them on an unread list
- (runtime-core) number a reloaded page's runtime streams from 1, not after the last page's

## [2026-11-15] - root@0.156.1, @chatic/landing@0.18.2

### Bug Fixes

- (landing) keep the reader signed in when the server refuses the account

## [2026-11-15] - No version updates

### Features

- (data,db,mobile) index a room's attachments and links in the device cache (ADR-0316)

### Documentation

- (adr) record the simulator first-read cost of a room media fill

### Other

- test: (data) pin photo-only and captioned photo messages in the media judge

## [2026-11-15] - No version updates

### Features

- (mobile,web,perf) run the device scenarios on either session owner and tag perf with it

## [2026-11-15] - No version updates

### Bug Fixes

- (session,auth,storage) keep the device guest id in the vault, not only in the page (ADR-0315)

## [2026-11-15] - No version updates

### Features

- (runtime-web,web) settle the session owner at boot and mirror a shell that holds it

## [2026-11-15] - No version updates

### Refactor

- (data,web,runtime-core) stream a room's answered feed ranges instead of reading them inline

## [2026-11-15] - No version updates

### Features

- (mobile,web,bridge-messages) restart the JS context when a native session ends (ADR-0314)

## [2026-11-15] - No version updates

### Features

- (runtime-core,runtime-web,sync,perf) add the page's mirror engine for a shell-owned session

## [2026-11-15] - No version updates

### Refactor

- (runtime-core,app-runtime) hold a media send's cloud through the engine, not runInCloud

## [2026-11-15] - No version updates

### Refactor

- (runtime-core,app-runtime,sync) route the page's remaining reads through the engine

## [2026-11-15] - No version updates

### Features

- (runtime-core,mobile,bridges) answer the page's runtime requests from the app's runtime

## [2026-11-13] - No version updates

### Features

- (runtime-mobile,mobile,runtime-core,logger) boot the session runtime in the phone app

## [2026-11-13] - No version updates

### Features

- (web/channels) add the room's mention and latest-message jump pills

## [2026-11-13] - root@0.156.0, @chatic/web@0.88.0

### Features

- (web/home) give the relay home one Chats tab and a direct 1:1 plus
- (web) give the relay home the same tabbed room list as a cloud
- (web) add haptics and motion to the home and notification screens
- (web) add the notifications tab, the find-me sheet and a 3-tab bottom nav

## [2026-11-13] - No version updates

### Features

- (runtime-mobile,db,mobile) build the native runtime's stores and cache on the app's storage

## [2026-11-13] - No version updates

### Bug Fixes

- (desktop) hide mini apps on prod, align quiet-hours mention switch

## [2026-11-13] - root@0.155.0, @chatic/desktop-web@0.57.0

### Features

- (desktop-web) give images and documents the voice file's menu
- (desktop-web) copy a link to a voice file and forward it
- (desktop-web) draw the voice file's own waveform in its dialog
- (desktop-web) call a voice-only message a voice file
- (desktop-web) cancel a file upload from its card
- (desktop) say when a download ends and show it in Finder
- (desktop-web) name each file that can't be sent in a dialog
- (desktop-web) show voice length in the tray and voice in the drop zone
- (desktop-web) open a voice file in a detail dialog
- (desktop-web) head two or more files with a count and download all
- (desktop-web) redesign the voice card with length, speed and menu

### Bug Fixes

- (desktop-web) lift a toast with an action over an open dialog
- (desktop-web) paint the waveform fill when the dialog opens mid-file
- (desktop-web) fill the voice waveform smoothly as it plays
- (desktop-web) close file dialogs with home, notify saves anywhere
- (desktop-web) keep message links to known clouds, forward anywhere
- (desktop-web) fold the attachment list for real

### Refactor

- (desktop-web) tidy the deeplink decode and download batch
- (desktop-web) tidy the voice and attachment changes
- (desktop-web) share one voice player per file across views

## [2026-11-13] - root@0.154.2, @chatic/landing@0.18.1

### Bug Fixes

- (landing) sign in by the provider's account id, as the apps do, not by its email

## [2026-11-13] - root@0.154.1, @chatic/web@0.87.1

### Features

- (web/home,web-ui-kit) match the home header to the redesign — 36px cloud avatar, no tier pill
- (web/home,web-ui-kit) lay a cloud's home out as a place row and chat tabs, not folding sections

### Refactor

- (web) hold the notification store and its reads app-wide, not in the notifications feature

### Other

- test: (web-e2e) find a cloud's places by their chips, not the old place rows

## [2026-11-13] - No version updates

### Refactor

- (runtime-core,app-runtime,web,desktop-web) hand the page its repositories via the engine

## [2026-11-13] - No version updates

### Features

- (runtime-mobile,mobile) build the runtime from react native's ports, not booted yet

## [2026-11-13] - No version updates

### Features

- (web/notifications) derive the notification inbox on the device (ADR-0312)

## [2026-11-13] - No version updates

### Features

- (web-ui-kit) add the notification parts — rows, chips, selection bar and jump pills

### Documentation

- (web-ui-kit) keep the FilterChip's quoted Figma name on one line

## [2026-11-13] - root@0.154.0, @chatic/landing@0.18.0

### Features

- (landing) open the account surface on app.chatic.io for production builds, won only (ADR-0311)

## [2026-11-13] - No version updates

### Refactor

- (runtime-core,app-runtime,web,desktop-web) reach the sockets and sync through the engine

## [2026-11-13] - root@0.153.1, @chatic/landing@0.17.2

### Refactor

- (data,http) remove the subscriptions/0/mine read, not called any more
- (landing) read the web subscription off the membership, not subscriptions/0/mine

## [2026-11-13] - No version updates

### Refactor

- (runtime-core,auth,app-runtime) run the session's commands through the engine

## [2026-11-11] - No version updates

### Bug Fixes

- (session) keep a cloud token while its identity token is valid, not its absent credential
- (auth,app-runtime) refuse a cloud token that names another user, not commit it (ADR-0310)

## [2026-11-11] - No version updates

### Bug Fixes

- (web,runtime-core) match invited clouds by the guest id too, not the relay uid alone

## [2026-11-11] - No version updates

### Refactor

- (auth,app-runtime,web,desktop-web) keep session tokens out of the screens' hands

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,app-runtime,session) read the session through the engine, without tokens

## [2026-11-11] - No version updates

### Features

- (bridge-messages,bridges,runtime-core) declare the runtime bridge contract (ADR-0309)

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,runtime-web,app-runtime) start the react surface from an engine (ADR-0308)

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,app-runtime) register push tokens and prime chat rooms outside react

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,app-runtime) run the credential guards outside react (ADR-0307)

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,runtime-web,app-runtime) keep the relay session up outside react

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,app-runtime) keep the connections with a controller outside react (ADR-0306)

## [2026-11-11] - No version updates

### Refactor

- (runtime-core,app-runtime) assemble the runtime in runtime-core (ADR-0305)

## [2026-11-11] - root@0.153.0, @chatic/desktop-web@0.56.0

### Features

- (desktop-web) set one notification level for a whole cloud
- (desktop-web) give a new channel its place's notification level
- (desktop-web) set one notification level for a whole place

### Bug Fixes

- (desktop-web) write a place level only in the session's own place
- (desktop-web) skip channels with no join of mine in place levels

### Documentation

- (desktop-web) document place and cloud notification levels

## [2026-11-11] - No version updates

### Refactor

- (data,runtime-web,app-runtime) open the local cache backend as a platform port

## [2026-11-11] - No version updates

### Bug Fixes

- (web/channels) catch an open room up to the channel record, not only its push

## [2026-11-11] - No version updates

### Refactor

- (session,transport,sync,auth,data,runtime-web) the core packages read no page (ADR-0304)

## [2026-11-11] - No version updates

### Features

- (web/channels) offer me last in the @ list, not leave me out

## [2026-11-11] - No version updates

### Refactor

- (auth,runtime-web,app-runtime) open the session's address as platform ports

## [2026-11-10] - No version updates

### Refactor

- (transport,runtime-web,app-runtime) open the transport's platform as ports

## [2026-11-10] - No version updates

### Refactor

- (storage) call the key-value backings stores, not media

## [2026-11-10] - No version updates

### Refactor

- (session,app-runtime,landing) the session has no default medium (ADR-0302)

## [2026-11-10] - No version updates

### Refactor

- (runtime-core,runtime-web,app-runtime) add runtime packages held by lint (ADR-0301)

## [2026-11-10] - No version updates

### Refactor

- (storage,admin,landing,block-kit-builder) reach web storage only via media in every app

## [2026-11-10] - No version updates

### Bug Fixes

- (lint) apply the root config's repo-path blocks under per-project lint

## [2026-11-10] - No version updates

### Refactor

- (session,transport,sync,auth,data) take logger from @chatic/logger, not the bridge

## [2026-11-10] - No version updates

### Refactor

- (http,transport,auth,app-runtime) sign relay requests in-house, drop lemon (ADR-0298)
- (desktop-web,theme,storage,app-runtime) reach web storage only via media in desktop-web

## [2026-11-10] - root@0.152.0, @chatic/web@0.87.0

### Features

- (web) open a cloud's mini apps through the hub in the Lab
- (web) add a mini app card to the Lab
- (mobile) open any https page in a sub webview with trust tiers

### Bug Fixes

- (web) tell the owner why a hub address cannot be a mini app
- (web) give the Korean mini app hint its singular key

### Refactor

- derive the external title once and share the card chevron

## [2026-11-10] - root@0.151.1, @chatic/desktop-web@0.55.1

### Bug Fixes

- (desktop-web) keep a cloud's mini app state from leaking across a switch

## [2026-11-10] - root@0.151.0, @chatic/desktop-web@0.55.0

### Features

- (desktop-web) open a cloud's mini apps through the hub
- (desktop-web) let a cloud owner keep several named mini apps
- (desktop-web) add a mini app section to settings
- (desktop) open any https page in a modal sub view with trust tiers
- (shared) add sub webview trust tiers and mini app launch params

### Bug Fixes

- (desktop-web) let the consent store take a missing account id
- (desktop) answer the sub view boot request with its one reply
- (desktop-web) keep mini app consent per account as well as host
- (desktop) cap how many URLs a sub view hands to the OS browser
- (desktop-web) name me by either place profile row in mini app params
- (desktop) answer every device chooser in a sub view with none

### Documentation

- (adr) record mini app consent as per account and host

### Refactor

- (shared) keep the hub hosts in one private list

## [2026-11-10] - root@0.150.4, @chatic/desktop-web@0.54.3

### Bug Fixes

- (desktop-web) let the cloud rail enter a suspended cloud

## [2026-11-10] - root@0.150.3, @chatic/desktop-web@0.54.2

### Bug Fixes

- (desktop-web) adopt legacy cloud records and follow guest links
- (desktop-web) list only the signed-in account's invited clouds

## [2026-11-09] - No version updates

### Refactor

- (admin,testbed) retire apps/testbed and rename apps/admin-v2 to apps/admin

### Chores

- (nx,scripts) drop config for deleted libs and a stale trace-report fixture

## [2026-11-09] - No version updates

### Refactor

- (web,app-runtime,storage,auth,config,shared) reach web storage only via media (ADR-0296)

## [2026-11-09] - No version updates

### Features

- (data,sync,web,desktop-web) handle revision notices; the chat cache only moves forward

### Bug Fixes

- (data) read revision notices without loading the socket client

## [2026-11-09] - No version updates

### Features

- (session,auth,data,app-runtime,web) name a paired cloud by its real name (ADR-0295)

## [2026-11-09] - No version updates

### Features

- (storage,auth,mobile,desktop) keep the session tokens in the shells' device vault (ADR-0293)

### Refactor

- (storage,session,auth) split session storage into secret and plain ports over storage media

## [2026-11-09] - No version updates

### Features

- (web,libs) hold phone apps to a version floor and drop the fallbacks below it

### Documentation

- (adr) renumber the version floor decision to ADR-0292

## [2026-11-09] - No version updates

### Features

- (web/channels) edit a message in the composer, not in its bubble (ADR-0292)

## [2026-11-09] - root@0.150.2, @chatic/web@0.86.5

### Features

- (web,desktop-web) name the reaction in the reactor sheet and the chip hint

### Documentation

- (web) record the measured android long-press timing, not a guess

## [2026-11-09] - No version updates

### Features

- (web,desktop-web) name an emoji on hover and long press in the pickers (ADR-0291)

## [2026-11-09] - No version updates

### Bug Fixes

- (mobile,app-runtime,web) keep converting a video through a short trip off the screen

## [2026-11-05] - root@0.150.1, @chatic/desktop-web@0.54.1

### Bug Fixes

- (desktop-web) move the place rail unread dot off the open tile logo

### Other

- test: (desktop-web) fix the quote in the unread dot test name

## [2026-11-05] - root@0.150.0, @chatic/desktop-web@0.54.0

### Features

- (desktop-web) show the open place's logo on the nav rail Home tile

## [2026-11-05] - No version updates

### Chores

- (chatic-apps-sdk) release 0.2.0

## [2026-11-05] - No version updates

### Features

- (mobile,chatic-apps-sdk) show no title bar unless the manifest asks for one (ADR-0290)

## [2026-11-05] - No version updates

### Documentation

- (chatic-apps-sdk) keep the assistant rules in AGENTS.md only, not twice

## [2026-11-05] - No version updates

### Documentation

- (chatic-apps-sdk) add a developer guide and rules for an ai assistant, shipped in the package

## [2026-11-05] - No version updates

### Features

- (mobile,chatic-apps-sdk,bridge-messages) let a sub webview page ask the os for the camera and microphone first (ADR-0289)

### Documentation

- (mobile,bridge-messages) put the camera and microphone on the page author, not the review (ADR-0289)

## [2026-11-05] - root@0.149.1, @chatic/desktop-web@0.53.1

### Bug Fixes

- (desktop-web) pick the route fallback skeleton by route

## [2026-11-05] - root@0.149.0, @chatic/desktop-web@0.53.0

### Features

- (desktop-web) link Apple to an account from the account hub
- (desktop-web) offer guests Apple sign-in on profile and account hub
- (desktop-web) sign in with Apple from the welcome page

### Refactor

- (desktop-web) type sign-in providers to the wired set

## [2026-11-05] - root@0.148.0, @chatic/desktop-web@0.52.0

### Features

- (desktop-web) mark new thread replies on the root and land on it

## [2026-11-05] - No version updates

### Features

- (web,mobile,landing,shared) link sub webview pages by app id, in the app only (ADR-0287)

## [2026-11-05] - No version updates

### Features

- (web-ui-kit,web) redraw the bottom nav as a glass pill that hugs its tabs (ADR-0286)

### Other

- test: (web-e2e,web-ui-kit) read the unselected MY tab from its button, not the screen text

## [2026-11-05] - root@0.147.5, @chatic/web@0.86.4

### Bug Fixes

- (web) drop the deleted sample pages from the lab and the debug screen
- (web) open the dou-raise page from the lab at its own address

## [2026-11-04] - root@0.147.4, @chatic/desktop-web@0.51.4

### Bug Fixes

- (desktop-web) center the date pill on its rule

## [2026-11-04] - root@0.147.3, @chatic/desktop-web@0.51.3

### Bug Fixes

- (desktop-web) unstack date pills and close the feed with today

## [2026-11-04] - root@0.147.2, @chatic/desktop-web@0.51.2

### Bug Fixes

- (desktop-web) show reactions on Threads and Saved page cards

## [2026-11-04] - No version updates

### Bug Fixes

- (web,data,mobile) print the last top-level message, time rooms by latest activity (ADR-0285)

## [2026-11-04] - root@0.147.1, @chatic/desktop-web@0.51.1

### Bug Fixes

- (desktop-web) lay read markers over the row corner, not on a line

## [2026-11-04] - root@0.147.0, @chatic/desktop-web@0.51.0

### Features

- (desktop-web) show who read each reply in the thread panel

## [2026-11-04] - root@0.146.0, @chatic/desktop-web@0.50.0

### Features

- (desktop-web) show read markers in the thread panel too
- (desktop-web) show members' faces on the message they last read

### Bug Fixes

- (desktop-web) draw read markers under the message body
- (desktop-web) leave an author's face off their own message
- (desktop-web) keep a late joiner's face off earlier messages

### Documentation

- (adr) record the read position markers decision

### Refactor

- (desktop-web) expose member read cursors for read markers

## [2026-11-04] - root@0.145.0, @chatic/desktop-web@0.49.0

### Features

- (desktop-web) draw a received HTML page in a permission-less frame
- (data,web) take an HTML page as an attachment, from desktop only

## [2026-11-04] - root@0.144.1, @chatic/desktop-web@0.48.1

### Refactor

- (desktop-web) drop the appearance card from the settings page

## [2026-11-04] - root@0.144.0, @chatic/desktop-web@0.48.0

### Features

- (desktop-web) open appearance settings in a popup from the menu

## [2026-11-03] - No version updates

### Features

- (mobile,chatic-apps-sdk) keep a sub WebView page's data on the device, per origin (ADR-0282)

## [2026-11-03] - root@0.143.4, @chatic/web@0.86.3

### Other

- test: (web) stop the login entry guard matching ROUTES.mypage.loginEmail

## [2026-11-03] - No version updates

### Features

- (web,config) add a dev-only email login screen behind feature.auth.emailLogin

## [2026-11-03] - No version updates

### Bug Fixes

- (ui-kit) rest the snackbar at one height on every screen and drop it sooner

## [2026-11-03] - No version updates

### Features

- (chatic-apps-sdk,mobile) add the library sub WebView pages talk to the app with (ADR-0281)

## [2026-11-03] - root@0.143.3, @chatic/landing@0.17.1

### Bug Fixes

- (landing) leave W-06's paid amount out where the port keeps no invoices, not show a dash
- (web/subscription) name a website-billed plan from its provider's list, not its raw product id

## [2026-11-03] - root@0.143.2, @chatic/web@0.86.2

### Other

- test: (web) stub utils/buildEnv under jest so the bridge barrel loads again

## [2026-11-03] - root@0.143.1, @chatic/web@0.86.1

### Bug Fixes

- (web) lift the snackbar above the chat composer and docked footers

## [2026-11-03] - No version updates

### Features

- (mobile,web,landing,shared) open sub WebView pages from app links (ADR-0279)

## [2026-11-03] - No version updates

### Features

- (mobile,bridge-messages,bridges) gate sub WebView pages on a manifest (ADR-0278)

## [2026-11-03] - No version updates

### Bug Fixes

- (web,web-e2e) answer a guest's membership and owned-cloud reads without the relay

## [2026-11-03] - No version updates

### Features

- (web/mypage) show MY's subscription row to a browser guest
- (web/mypage) list Raise DoU in the Lab for everyone, with the experiments in one card

## [2026-11-03] - No version updates

### Features

- (mobile,bridge-messages,bridges) specify the sub WebView page protocol (ADR-0277)

## [2026-11-03] - root@0.143.0, @chatic/landing@0.17.0

### Features

- (landing) run sandbox payments on the payment server's mock provider, dev hosts only (ADR-0263)
- (http,data) take an optional sandbox query on the six payer-scoped subscription calls
- (landing) let the server's trialEligible decide the free trial (ADR-0255)
- (landing) hold back the free trial, charging a first subscription at once (ADR-0255)
- (landing) bill outside Korea in dollars through a card field in our own dialog (ADR-0255)
- (landing) keep cards and prices per payment provider, amounts in minor units

### Bug Fixes

- (landing) join a settled payment back to its subscription so W-06 stops spinning
- (landing) let W-08's order summary span the phone width again, not shrink to its content
- (landing) keep W-08's entries when going back from W-05, not an empty form

### Documentation

- (adr) renumber the landing billing-country ADR to 0262, not 0255

### Refactor

- (landing) drop the in-page mock from the app, keep the fake server for tests (ADR-0264)

### Other

- test: (web-e2e) keep the signed-in member a member through the place switch

## [2026-11-03] - No version updates

### Features

- (web,web-e2e) hand a browser tab's subscription to the website, not "app only" (ADR-0276)

## [2026-11-03] - No version updates

### Bug Fixes

- (app-runtime,db,web) keep a browser tab's invited clouds in session storage (ADR-0275)

## [2026-11-03] - root@0.142.0, @chatic/web@0.86.0

### Features

- (web) name the sample1 Lab row Enhance DoU

## [2026-11-03] - No version updates

### Features

- (web,bridge-messages) sign in from a relay code the shell hands back, the way desktop does

## [2026-11-02] - No version updates

### Features

- (web,config) list the sub WebView pages in the Lab behind debug mode, as "In-app"

## [2026-11-02] - No version updates

### Bug Fixes

- (data) send an office file the OS mistypes, not refuse it

## [2026-11-02] - No version updates

### Features

- (mobile,bridge-messages,bridges) give a sub WebView page a key per origin (ADR-0271)

## [2026-11-02] - No version updates

### Features

- (web,web-ui-kit) record voice messages in a sheet opened from the attach panel
- (mobile) record voice messages in the shell and keep audio files
- (web,data,web-ui-kit) send, record and play audio on the phone
- (bridge-messages,bridges) add the shell's voice-message recorder messages

### Documentation

- (adr) the phone sends, records and plays audio, and the shell records it (ADR-0268)

### Other

- build: (mobile) record the Podfile checksum for the Microphone permission handler

## [2026-11-02] - No version updates

### Features

- (admin-v2,http,data,app-runtime) let the users screen list and register on either stage

## [2026-11-02] - No version updates

### Features

- (mobile,bridge-messages,bridges) let a sub WebView page open the share sheet (ADR-0265)

## [2026-11-02] - No version updates

### Features

- (web,config) list the sub WebView test pages in the Lab, in dev builds only
- (web,mobile) open and inspect a sub WebView page from a dev build

## [2026-11-02] - No version updates

### Features

- (admin-v2) give each stage its own endpoint keys, not a rewritten path (ADR-0268)

## [2026-11-02] - root@0.141.4, @chatic/desktop-web@0.47.4

### Bug Fixes

- (desktop-web) delete the message from an image's Delete file
- (desktop-web) fill the image More button only while its menu is open

## [2026-11-02] - root@0.141.3, @chatic/desktop-web@0.47.3

### Bug Fixes

- (desktop-web) match the image hover bar to the design

## [2026-11-02] - No version updates

### Refactor

- (bridge-messages) rename @chatic/app-messages to @chatic/bridge-messages

## [2026-11-02] - root@0.141.2, @chatic/desktop-web@0.47.2

### Bug Fixes

- (desktop-web) open the thread a list row previews, not just its room

## [2026-11-02] - root@0.141.1, @chatic/desktop-web@0.47.1

### Bug Fixes

- (desktop-web) open the read list on click, not hover

## [2026-11-02] - root@0.141.0, @chatic/desktop-web@0.47.0

### Features

- (desktop-web) list who read a message when hovering its read count
- (desktop-web) work out who read each message, not only how many

### Bug Fixes

- (desktop-web) keep the read list steady across pointer and keyboard

### Documentation

- (adr) desktop works out who read a message from join rows

## [2026-11-02] - No version updates

### Features

- (mobile,web,app-messages) give sub WebView pages a host of their own (ADR-0265)

## [2026-11-02] - root@0.140.2, @chatic/desktop-web@0.46.2

### Bug Fixes

- (desktop-web) scroll settings inside the page, not the whole window

## [2026-11-02] - No version updates

### Features

- (mobile,web,app-messages) show reviewed pages in a sub WebView with no bridge (ADR-0265)

## [2026-11-02] - root@0.140.1, @chatic/desktop-web@0.46.1

### Bug Fixes

- (desktop-web) scope the notifications inbox by cloud, not by place id alone (ADR-0266)

## [2026-11-02] - root@0.140.0, @chatic/desktop-web@0.46.0

### Features

- (desktop-web) play voice files in their card, not a full viewer

## [2026-11-02] - root@0.139.0, @chatic/desktop-web@0.45.0

### Features

- (desktop-web) let users pick their own shell colours
- (desktop-web) render shell palettes from the derive rule
- (desktop-web) derive shell palette tokens from three colours

## [2026-11-02] - root@0.138.1, @chatic/desktop-web@0.44.1

### Bug Fixes

- (desktop-web) keep the sidebar search field visible on tinted lists

## [2026-10-30] - No version updates

### Refactor

- (auth,app-runtime) move the session use cases, pairing and socket auth into @chatic/auth

## [2026-10-30] - No version updates

### Features

- (desktop-web,data,web) send voice files from desktop as file cards

## [2026-10-30] - root@0.138.0, @chatic/desktop-web@0.44.0

### Features

- (desktop-web) add shell theme palettes to Settings
- (desktop-web) show seen and not-seen counts under each author block

## [2026-10-30] - root@0.137.1, @chatic/desktop-web@0.43.3

### Bug Fixes

- (desktop-web) tint the whole saved message around its tag

## [2026-10-30] - root@0.137.0, @chatic/landing@0.16.0

### Features

- (landing) align the home header, hero and pricing with the new spec

## [2026-10-30] - No version updates

### Refactor

- (sync,app-runtime) move the sync manager, plans and background receive into @chatic/sync

### Other

- test: (app-runtime) load the sync data graph without a dynamic import in init.test

## [2026-10-30] - root@0.136.2, @chatic/desktop-web@0.43.2

### Bug Fixes

- (desktop-web) keep the thread toolbar off the first line of text
- (desktop-web) offer room members as @ suggestions in thread cards

## [2026-10-30] - root@0.136.1, @chatic/desktop-web@0.43.1

### Bug Fixes

- (desktop-web) show my place photo on the rail avatar at sign-in

## [2026-10-30] - root@0.136.0, @chatic/desktop-web@0.43.0

### Features

- (desktop-web) tag saved messages and draw Saved like Threads
- (desktop-web) tag saved messages in the row, not only in the menu
- (desktop-web) draw saved messages live on the Saved page, by thread

## [2026-10-30] - root@0.135.2, @chatic/web@0.85.3

### Bug Fixes

- (web) offer invited clouds as pairing approval targets, not owned clouds only

## [2026-10-30] - root@0.135.1, @chatic/web@0.85.2

### Bug Fixes

- (web) ask for the camera before opening it in the app, and point a refusal at settings

## [2026-10-30] - root@0.135.0, @chatic/landing@0.15.0

### Features

- (landing) redesign alert dialogs and the plan-change completion screens
- (landing) redesign the store-subscriber notice to the new spec

## [2026-10-30] - root@0.134.0, @chatic/desktop-web@0.42.0

### Features

- (desktop-web) group join notices and add text size and density settings
- (desktop-web) group adjacent join notices into one line
- (desktop-web) add text size and message density preferences

## [2026-10-30] - root@0.133.0, @chatic/desktop-web@0.41.0

### Features

- (desktop-web) invite-link-first onboarding with a preview step
- (desktop-web) preview an invite before joining it
- (desktop-web) walk the invite page through paste, preview and join
- (desktop-web) show invite progress dots and slide between steps
- (desktop-web) lead Welcome with the invite link, document the join

### Bug Fixes

- (desktop-web) block a previewed invite whose expiry time has passed
- (desktop-web) keep the reconnecting banner off the held invite page
- (desktop-web) block a previewed invite past its grace window

### Documentation

- (desktop-web) note a quit during the invite preview keeps the guest

### Other

- test: (desktop-web) drive the invite router spec through preview and join

## [2026-10-30] - No version updates

### Refactor

- (transport,app-runtime) move the socket manager and http into @chatic/transport

## [2026-10-30] - root@0.132.0, @chatic/landing@0.14.0

### Features

- (landing) redesign payment methods, billing history and billing info to the new specs

## [2026-10-30] - root@0.131.0, @chatic/landing@0.13.0

### Features

- (landing) redesign plan change and cancellation to the new specs
- (landing) redesign the payment status and completion screens to the new specs
- (landing) redesign checkout details and the email step to the new specs
- (landing) redesign the sign-in screens and the purchase-flow header

## [2026-10-30] - root@0.130.1, @chatic/web@0.85.1

### Refactor

- (session,app-runtime) move the session store and scope into @chatic/session

### Other

- test: (web) wait for the leave dialog to close, not only for the toast

## [2026-10-30] - root@0.130.0, @chatic/web@0.85.0

### Features

- (web) scan the pairing qr live in the page instead of from a photo

## [2026-10-30] - No version updates

### Features

- (config) turn device pairing on in every stage

## [2026-10-30] - root@0.129.0, @chatic/web@0.84.0

### Features

- (web) show the open room's raw channel and messages in the debug panel

## [2026-10-30] - No version updates

### Refactor

- (app-runtime) hold the layers the package will split along (ADR-0253)

## [2026-10-30] - root@0.128.0, @chatic/landing@0.12.0

### Features

- (landing) redesign subscription shells, plans, list and detail to the new specs

## [2026-10-30] - root@0.127.1, @chatic/web@0.83.1

### Bug Fixes

- (web) say so when the device or approval list is empty

## [2026-10-29] - root@0.127.0, @chatic/desktop-web@0.40.0

### Features

- (desktop-web) list the threads I take part in on a Threads page
- (desktop-web) show each thread's root and newest replies on a card
- (desktop-web) reply to a thread from its Threads page card

### Bug Fixes

- (desktop-web) draw Threads page cards with the thread panel row
- (desktop-web) keep Threads page order and mark seen only when shown

### Documentation

- (desktop-web) document the Threads page and record ADR-0252

### Refactor

- (desktop-web) check the Threads unread dot without sorting

## [2026-10-29] - No version updates

### Bug Fixes

- (block-kit,web-ui-kit) draw inline code as a bordered accent chip

## [2026-10-29] - root@0.126.0, @chatic/web@0.83.0, @chatic/desktop-web@0.39.0

### Features

- (desktop-web) re-check paired clouds on returning to the window, not only every ten minutes
- (web,app-runtime,desktop-web) pair a signed-out device, approve from an account (ADR-0247)
- (desktop-web) add device pairing — browser code screen, approval, devices, logout
- (shell-adapter) sign the virtual shell in from a phone with yarn local:pair
- (web,app-runtime) re-check paired clouds through the relay and leave a revoked one
- (web,app-runtime) end the sign-ins an approving app approved when it signs out
- (web) tell a phone signed in by another phone that it is a secondary device
- (web,app-runtime) list a guest's paired clouds in the switch sheet
- (web) add device management with my devices and the sign-ins this app approved
- (web,app-runtime) add the approval screen a signed-in app approves a web sign-in from
- (web,app-runtime) add the code screen a guest signs in from another device with
- (http,data,app-runtime,config) add the pairing rest layer behind a dev-only flag
- (mobile,web) pass the page's camera options to the picker, and read a pairing qr
- (app-runtime) send each shell's own platform on device.save, not web for every client
- (data,app-runtime) list and unlink my devices on the active slot, not the relay

### Bug Fixes

- (app-runtime) bind the paired-cloud store's subscribe, which hooks pass detached
- (web) say when removing a device or an approval fails, and read the pairing flag in one place
- (app-runtime) keep a paired cloud on the list when its switch fails after the re-issue
- (desktop-web) still log out after releasing the active cloud when the confirm is cancelled
- (web,app-runtime,desktop-web) name a device by its system, not the user agent the server kept

### Documentation

- (app-runtime) say what each of the four pairing files is, since their names are close
- (adr) device pairing screens follow the session kind (ADR-0246)

### Refactor

- (app-runtime) narrow the relay token's auth record instead of asserting it
- (app-runtime) hold the paired-cloud list and the code request flow in classes
- (app-runtime) keep the paired-cloud lifecycle in one class, not three modules

### Chores

- (deps) bump chatic sockets sdk for user.list-device and user.unlink-device

### Other

- test: (web-e2e) pin the web code screen's approved and expired paths

## [2026-10-29] - root@0.125.0, @chatic/desktop-web@0.38.0

### Features

- (desktop-web) drop the per-message read receipt (ADR-0251)

### Documentation

- (adr) record why desktop shows no read receipt, not a hover line

## [2026-10-29] - No version updates

### Features

- (http,data,landing) reopen card management on the payment service's cards (ADR-0250)

## [2026-10-29] - root@0.124.0, @chatic/landing@0.11.0

### Features

- (http,data,landing) carry the web subscription calls in the shared repository
- (landing) change the card from the subscription, and open the mobile card page
- (landing) let a phone browse, sign in and pay on the subscription site
- (landing) hide the card and billing-email screens until their servers exist (ADR-0248)
- (landing) stop a trial's upgrade on W-14 with the reason, not a failed change
- (landing) run the account surface on the subscription server, not only the mock (ADR-0248)

### Bug Fixes

- (landing) leave out the last links into the billing history without its server
- (landing) send an empty object with a POST that carries nothing
- (landing) read a closed card window as cancelled, not as a declined card
- (landing) have the mock behind the server speak for the signed-in account, not its scenario's

### Documentation

- (landing) bring the README's test count up to date

### Other

- ci: (landing) build the landing site with the web app's env secrets, not its own

## [2026-10-29] - No version updates

### Features

- (admin-v2) refund a web subscription from the membership console, on Development only
- (http,data) add the admin refund of a web subscription

## [2026-10-29] - root@0.123.1, @chatic/desktop-web@0.37.2

### Bug Fixes

- (desktop-web) keep Home on Mod+0, clouds on Mod+1-9

## [2026-10-29] - No version updates

### Bug Fixes

- (web/share) open the shared room with its row, as the home list does

## [2026-10-29] - No version updates

### Features

- (desktop-web,desktop) switch cloud and place by number key

## [2026-10-29] - root@0.123.0, @chatic/web@0.82.0

### Features

- (web) name an invite's inviter by place nickname and its room by channel name

### Bug Fixes

- (web) declare the inviter nickname and room name on InviteInfo instead of raising the api types

### Documentation

- (web) bring the invite docs in line with the 24-hour default and the card-less place invite

### Other

- test: (web-e2e) give the pending relay invite fixture the inviter's place nickname
- build: (web) raise the backend api types to 0.26.1003 for the inviter nickname and room name

## [2026-10-28] - root@0.122.1, @chatic/desktop-web@0.37.1

### Bug Fixes

- (desktop-web) match viewer control pill to Figma, centre its row
- (desktop-web) give the viewer pill a white glass surface

## [2026-10-28] - root@0.122.0, @chatic/desktop-web@0.37.0

### Features

- (desktop-web) image viewer control pill with rotate and slider

## [2026-10-28] - root@0.121.2, @chatic/desktop-web@0.36.2

### Bug Fixes

- (desktop-web) draw a member name with a space as one mention pill

## [2026-10-28] - root@0.121.1, @chatic/desktop-web@0.36.1

### Bug Fixes

- (desktop-web) draw no link card under a deleted message

## [2026-10-28] - root@0.121.0, @chatic/desktop-web@0.36.0

### Features

- (desktop-web) zoom the image viewer around the cursor
- (desktop-web) pan a zoomed photo and double-click to zoom
- (desktop-web) zoom the image viewer on click, with zoom controls

### Refactor

- (desktop-web) cheapen image-viewer zoom and pan hot paths

## [2026-10-27] - No version updates

### Features

- (shell-adapter) open a url the web asks for in a new tab, not refuse it
- (block-kit,web) draw webhook cards to the new design, title linked to the report (ADR-0246)

## [2026-10-27] - No version updates

### Features

- (web,config,web-ui-kit) lock a room's message input, threads included, as a lab experiment

## [2026-10-27] - root@0.120.1, @chatic/desktop-web@0.35.7

### Bug Fixes

- (desktop-web) keep invited clouds on a guest's logout too (ADR-0245)

## [2026-10-27] - root@0.120.0, @chatic/web@0.81.0

### Features

- (web) let ending subscriptions add clouds and resubscribe on the lapsed tier (ADR-0240)

## [2026-10-27] - root@0.119.0, @chatic/web@0.80.0

### Features

- (web) judge room owners by join role and remove members by scope (ADR-0237, 0238)

## [2026-10-27] - No version updates

### Features

- (web,landing) name Korean screen copy by the product glossary, not mixed terms

## [2026-10-27] - root@0.118.0, @chatic/web@0.79.0

### Features

- (mobile,web) share files and text from other apps into a Dou room
- (mobile,web,app-messages) open OS share-sheet items on /share
- (web) compose a share into up to five rooms of a cloud and place
- (mobile) take Android share-sheet items into the share page
- (mobile) take iOS share-sheet items through a share extension

### Bug Fixes

- (mobile) take an Android shared stream only under the sender's grant
- (web) discard an unsent share however its page is left
- (mobile) let an Android share go when the next one arrives

### Documentation

- (adr) say where the iOS share extension puts a share
- (adr) renumber ADR-0231 to ADR-0234

### Refactor

- (mobile,web) reuse the picker's sweep and errors for shares

## [2026-10-27] - root@0.117.1, @chatic/desktop-web@0.35.6

### Bug Fixes

- (desktop-web) split author blocks by minute, not a 5-minute chain

## [2026-10-27] - No version updates

### Bug Fixes

- (desktop-web,web) read stacked marks, not bold with stray asterisks

## [2026-10-27] - root@0.117.0, @chatic/landing@0.10.0

### Features

- (landing) count clouds and places in the plan copy, not conversation spaces and chat rooms

## [2026-10-27] - root@0.116.0, @chatic/landing@0.9.0

### Features

- (landing) list the plans on every host so the prices can be reviewed before checkout opens

## [2026-10-27] - root@0.115.0, @chatic/landing@0.8.0

### Features

- (landing) print the business details in the footer, as the designs do
- (landing) shut the code field when a code dies or the address locks, as the designs do
- (landing) verify the billing email on its own step before checkout, not in the details form
- (landing) change a billing email from the shared popup on billing info, with nothing to save
- (landing) speak in the formal register on the subscription management screens
- (landing) draw the sign-in states and no-account page to the designs, in the formal register
- (landing) verify billing emails by a code ticket from the port, not rules in the screens
- (landing) link the home header to the plans and to sign-in where subscriptions are open

### Bug Fixes

- (landing) give a fresh code for an address whose code is spent, not the dead ticket
- (landing) brace the resend-lock guard in the mock port so the landing lint passes
- (landing) brace the mock's resend-lock check, not a bare multi-line if

## [2026-10-27] - No version updates

### Features

- (config,http,app-runtime,admin-v2) read the archive address from VITE_ARCHIVE_ENDPOINT
- (http,data,admin-v2) send logs and issue reports to the archive service

## [2026-10-27] - root@0.114.0, @chatic/landing@0.7.0

### Features

- (landing) draw the checkout screens on the mock port, not placeholders
- (landing) draw the subscription list, detail and cancel screens, not placeholders
- (landing) build the billing screens and a refund policy page marked as a proposal
- (landing) draw the subscription entry pages, not placeholders
- (landing) carry the store plan, decline reason, retries and restore deadline in the view types
- (landing) add the subscription account surface on a mock port, open on dev hosts only

### Bug Fixes

- (landing) offer no resubscribe on a subscription the next one replaced
- (landing) keep the plan card's English price inside a five-column grid, not over the next card
- (landing) offer cancelling in the account sidebar only where the detail screen does

### Documentation

- (landing) describe the drawn subscription screens, not placeholders, and their extra entry URLs

### Refactor

- (landing) move useDeviceDetect to the app level, not the deep-link page

### Other

- test: (landing) read the plan name from the account sidebar in the routes test, not the whole page
- test: (landing) stand screens in by their ids in the subscription routes test, not placeholder copy

## [2026-10-26] - root@0.113.0, @chatic/web@0.78.0, @chatic/landing@0.6.2, @chatic/desktop-web@0.35.5

### Features

- (mobile) keep web content off side insets, not under the status bar
- (web) fill iphone duo's inner display, not a centred 860 column
- (mobile) tell the web where iphone duo folds, not leave it guessing
- (web) move dialogs and the tab bar off iphone duo's fold
- (web) keep form screens in a centred column, not 800px wide
- (web) centre a 600px phone column with grey margins, not fill

### Bug Fixes

- (mobile) run the ios shell under the scene life cycle, not quit
- (mobile) follow the app window when a scene reconnects

### Documentation

- (adr) record the fold contract and the form column

### Refactor

- trim duplicated fold query and form width literal

### Other

- build: (mobile) build the ios shell with xcode 27.1, not stop in pods
- revert: (duo) drop the fold signal and the per-screen form column

## [2026-10-26] - No version updates

### Bug Fixes

- (web-ui-kit,web) draw the avatar stroke over the picture, not around it

## [2026-10-26] - No version updates

### Bug Fixes

- (web,data,desktop-web) list a relay 1:1 in the relay's place, not by its sid (ADR-0230)

## [2026-10-26] - root@0.112.1, @chatic/web@0.77.1, @chatic/landing@0.6.1, @chatic/desktop-web@0.35.4

### Documentation

- (admin-v2) describe socket-lab as it is now and add the users feature

### Refactor

- (admin-v2) remove socket-lab and memberships code nothing imports
- (desktop-web) drop the mute toggle and mention counters nothing calls
- retire six bridge requests no web sends, and the shells' dead bridge code
- (web,data) delete dead helpers and the drained invite stub-era migration
- (auth-sign,app-runtime,web) drop fields and paths nothing reads or takes
- (web-ui-kit) drop ButtonGroup and Button's deprecated accent prop for tone
- (config,data,shared,perf) remove exports only their own tests used
- (ui-kit) delete eight primitives nothing imports, and the deps only they pulled

### Chores

- (mobile) drop native deps and the web target nothing uses

### Other

- perf: (data) hold the sync cursor for 30 minutes again, not the migration's 5

## [2026-10-26] - root@0.112.0, @chatic/web@0.77.0

### Features

- (admin-v2) give statistics four more views, not just goal cards
- (admin-v2) open the log console on purpose tabs in korean and english (ADR-0228)
- (web) turn statistics on with a built-in policy, not off until a server route (ADR-0229)

## [2026-10-26] - No version updates

### Features

- (web,landing) cap places per owned cloud at 5, not 10

## [2026-10-23] - root@0.111.2, @chatic/desktop-web@0.35.3

### Bug Fixes

- (desktop-web) scope the notifications inbox to the active place

## [2026-10-23] - root@0.111.1, @chatic/desktop-web@0.35.2

### Bug Fixes

- (desktop-web) open the emoji picker on the recently used tab

## [2026-10-23] - root@0.111.0, @chatic/web@0.76.2, @chatic/landing@0.6.0, @chatic/desktop-web@0.35.1

### Features

- (landing) give the route error screen its copy in both languages

### Documentation

- (policy-content,theme,app-messages,bridges,http) repoint lines the landing refactor made stale

### Refactor

- (landing) follow the web app's layering and route from ROUTES (ADR-0225)

### Other

- ci: typecheck and test landing in the verify gate, not only lint

## [2026-10-23] - No version updates

### Features

- (logger,web,mobile) mask without a device salt — fingerprint tokens only
- (logger) show an email domain only for common mail providers
- (logger,web,mobile) keep a fingerprint and a partial display in masked values (ADR-0224)

## [2026-10-23] - No version updates

### Features

- (http,app-runtime,perf) tell relay requests from cloud backend ones in api_request
- (logger,http,app-runtime) measure api requests and gate statistics by app version

## [2026-10-23] - No version updates

### Bug Fixes

- (landing,mobile) drop the /auth/\* link claim, not used on this host
- (landing,mobile) claim only the link paths in the ios association file, not every path

## [2026-10-23] - No version updates

### Bug Fixes

- (app-runtime,web,desktop-web) re-issue an owned cloud a guest held, as its owner (ADR-0223)

## [2026-10-23] - No version updates

### Features

- (web,mobile,bridges,logger) wire statistics through the log pipeline, off by default

## [2026-10-22] - No version updates

### Features

- (perf,web,mobile) record traces on the log pipeline beside firebase, not instead (ADR-0222)

## [2026-10-22] - No version updates

### Features

- (app-runtime) put a failed request's status on the log entry, not only in its data
- (logger,http,app-messages) carry statistics on the log pipeline, off by default

## [2026-10-22] - root@0.110.1, @chatic/web@0.76.1

### Bug Fixes

- (web) name a cloud 1:1 peer with no place profile by their cloud profile (ADR-0221)

## [2026-10-22] - No version updates

### Bug Fixes

- (app-runtime,data,web,desktop-web) read and rename clouds on the relay (ADR-0221)

## [2026-10-21] - root@0.110.0, @chatic/desktop-web@0.35.0

### Features

- (desktop-web) show the sources behind each cloud row in debug mode

## [2026-10-21] - root@0.109.2, @chatic/desktop-web@0.34.6

### Bug Fixes

- (desktop-web) keep the cloud tile dot to clouds the menu lists

## [2026-10-21] - No version updates

### Bug Fixes

- (data) stop a list fetched before a create or delete from undoing it

## [2026-10-21] - root@0.109.1, @chatic/desktop-web@0.34.5

### Features

- (desktop) add nav rail and fold cloud and place rails into one
- (desktop) restyle the Home sidebar after the nav rail design
- (desktop) capture DMs, thread replies and reactions into the inbox
- (desktop) add the Notifications nav panel over the inbox
- (desktop) add selection, delete and mark-all-read to Notifications
- (desktop) add the Channels nav list with previews and recency order
- (desktop) add the DM nav list with peer names and recency order
- (desktop) move Saved items into a main-pane page with filters
- (desktop) welcome an empty place with a getting-started checklist

### Bug Fixes

- (desktop) show Home on the cloud switcher when no cloud is set
- (desktop) blend the place tiles into the rail they now sit on
- (desktop) match the Notifications selection mode to the design
- (desktop) name other-place inbox and saved items by their channel
- (desktop-web) page older history past deleted messages
- (desktop-web) create a channel only once a place switch lands
- (desktop-web) keep the room opened while a removal is answered

### Other

- style: (desktop) draw place initials at the cloud tile's scale
- test: (desktop-web-e2e) add a live e2e suite for the nav rail screens
- test: (desktop-web-e2e) cover two people, from invite to banner
- test: (desktop-web-e2e) cover files, repeated deletes, unread and other places

## [2026-10-21] - root@0.109.0, @chatic/web@0.76.0

### Features

- (web) give every text field one return-key rule, not one per screen (ADR-0220)

## [2026-10-21] - No version updates

### Bug Fixes

- (web/search) open a reply hit on its thread alone, so back returns to search

## [2026-10-20] - root@0.108.2, @chatic/desktop-web@0.34.4

### Bug Fixes

- (desktop-web) stop re-sending a place switch the server refused

## [2026-10-20] - root@0.108.1, @chatic/desktop-web@0.34.3

### Bug Fixes

- (desktop-web) keep composer attachments after leaving the room

## [2026-10-20] - root@0.108.0, @chatic/web@0.75.0

### Features

- (web) title a group by its name for every member, not my join nick (ADR-0218)
- (mobile,web) mark a chat push by room shape and show the sender's face (ADR-0217)

### Bug Fixes

- (mobile) keep a push tap's context when the room id has a colon

### Other

- test: (mobile) pin the tap path against the push service's APNs encoding

## [2026-10-20] - No version updates

### Bug Fixes

- (desktop-web,ui-kit) show the server's words in failure toasts

## [2026-10-20] - No version updates

### Bug Fixes

- (web/home) list a cloud's group section above its 1:1 section, not below

## [2026-10-20] - root@0.107.0, @chatic/web@0.74.0

### Features

- (web) split a cloud's home into 1:1 and group sections, and start a 1:1 (ADR-0216)

## [2026-10-20] - No version updates

### Bug Fixes

- (app-runtime) reopen a socket the SDK rotation left closed (ADR-0215)

## [2026-10-20] - No version updates

### Features

- (app-runtime,web) name the close behind a 499 in socket_request

### Bug Fixes

- (app-runtime,web) ping a socket that reads verified on resume (ADR-0213)

## [2026-10-19] - No version updates

### Features

- (local) run the virtual shell from @lemoncloud/hybrid-shell

## [2026-10-19] - root@0.106.3, @chatic/landing@0.5.6

### Bug Fixes

- (landing) route /i invites to the bounce page and open the app from it on load (ADR-0212)

## [2026-10-19] - root@0.106.2, @chatic/desktop-web@0.34.2

### Bug Fixes

- (ci) record the triggering merge in the dev version bump
- (desktop-web) clear a rejected invite code's error once it is edited
- (web,web-ui-kit) give icon buttons translated accessible names

### Other

- test: (desktop) pin the origin gate on the renderer IPC channels
- test: (mobile) pin that a refused OpenURL never reaches the OS
- ci: (deploy-dev) bump versions from the develop tip, not the queued sha

## [2026-10-19] - root@0.106.1, @chatic/desktop-web@0.34.1

### Bug Fixes

- (desktop-web) show an invite's server reason inside the dialog
- (desktop-web) hide phone invites from guests, show the server reason
- (desktop-web) say why an invite send failed and log the reason

## [2026-10-19] - No version updates

### Bug Fixes

- (web,app-runtime) stop asking delegate-cloud for the relay when a relay push arrives

### Refactor

- (data,web) read a push's relay cid through one shared helper

## [2026-10-19] - root@0.106.0, @chatic/web@0.73.0, @chatic/desktop-web@0.34.0

### Features

- (web) list a cloud 1:1 in its place's chat-room section, still without making one
- (desktop-web) list a cloud 1:1 in its own place, not every place its peer shares
- (data) file a cloud 1:1 under its own place, never the reader's

### Documentation

- (adr) a cloud 1:1 belongs to the place it was opened in (ADR-0210)

## [2026-10-19] - root@0.105.2, @chatic/web@0.72.1

### Other

- test: (web) judge the message-token budget tests by their fastest run, not a single one

## [2026-10-19] - No version updates

### Bug Fixes

- (web,web-e2e) read a relay invite again when its socket closes on resume, not fail

## [2026-10-19] - No version updates

### Bug Fixes

- (shared,mobile,web) open encoded invite links with text glued after the token

## [2026-10-19] - root@0.105.1, @chatic/desktop-web@0.33.1

### Bug Fixes

- (desktop-web) keep a signed-in account's guest invites (ADR-0209)

## [2026-10-16] - root@0.105.0, @chatic/desktop-web@0.33.0

### Features

- (desktop-web) preview composer attachments before sending

## [2026-10-16] - No version updates

### Features

- (scripts) start the app locally with one yarn local, the virtual shell by default
- (virtual-shell) run the web as inside the mobile app, in one browser tab (ADR-0208)

### Documentation

- (agents,adr) make the virtual shell the default local run, with its own procedure (ADR-0208)

### Refactor

- (web-e2e,fake-shell) share the fake native shell's core from libs/fake-shell

## [2026-10-16] - No version updates

### Other

- revert: (app-runtime,web,data,logger) roll back the reclaim, switch refresh and place-list log

## [2026-10-16] - No version updates

### Features

- (web,mobile,app-messages) show and clear the native and web caches side by side

## [2026-10-16] - No version updates

### Bug Fixes

- (app-runtime) reclaim an owned cloud whose token was issued to another account (ADR-0207)

## [2026-10-15] - No version updates

### Bug Fixes

- (web/channels) show a gap between thread replies, not silently drop the replies inside it
- (web/channels) re-check only rows cached before this run, not the ones it just fetched
- (web,data) show a chat gap and fill it from the cache first, not jump across it

## [2026-10-15] - No version updates

### Bug Fixes

- (web/channels) keep a ?chatNo jump through a re-run, not lost on entry
- (web/search) land a search hit on thread replies and system notices, not "not found"

## [2026-10-15] - No version updates

### Bug Fixes

- (web,perf) accept an invite only once read, take the relay room from its push (ADR-0205)

## [2026-10-15] - No version updates

### Bug Fixes

- (web/invite) accept a relay invite as the relay account, not the cloud left open

## [2026-10-15] - No version updates

### Bug Fixes

- (app-runtime,desktop-web) let a verified socket overrule a latched offline flag (ADR-0204)

## [2026-10-14] - root@0.104.2, @chatic/desktop-web@0.32.2

### Bug Fixes

- (desktop-web) unread dots back to lime, drop status-dot token
- (desktop-web) restore original selection fills, drop olive token
- (desktop-web) lime fill for the picked segmented option
- (desktop-web) restore textbox role after the mention list closes
- (desktop-web) group quiet-hours times and print the locale clock
- (desktop-web) named panel landmarks, inbox list semantics and focus
- (desktop-web) readable selection, status dots and self-pill cue
- (desktop-web) honest snooze label with boundary tick and settings link
- (desktop-web) safer mention typeahead defaults, hints and semantics
- (desktop-web) inbox follows the channel read cursor, stays open for catch-up
- (desktop-web) unify notification wording and describe notify levels
- (desktop-web) pill mentions only at a word boundary for known targets

### Documentation

- (desktop-web) unpicked-mention hint and bare-at default in composer doc

### Refactor

- (desktop-web) share mention, time and label helpers

### Other

- revert: (desktop-web) restore the original channel notify picker

## [2026-10-14] - root@0.104.1, @chatic/desktop-web@0.32.1

### Bug Fixes

- (desktop-web) keep phone Send enabled so empty submits validate
- (desktop-web) review nits, menu fallback, field error pairs
- (desktop-web) phone submit always runs number validation
- (desktop-web) shared form errors, dialog seeding, quiet-hours live region
- (desktop-web) settings rows, notification entry, cloud vocabulary
- (ui-kit) 36px target floor, control-token edges, selectable prose
- (desktop-web) one account surface, grouped menu, safe guest logout
- (desktop-web) one PageShell for me-pages with named back targets
- (desktop-web) mount join dialog at router, guest-only invite entry

### Refactor

- (desktop-web) reuse rows, single cloud-name cap, slimmer shell

## [2026-10-14] - root@0.104.0, @chatic/desktop-web@0.32.0

### Features

- (desktop-web) recover invited cloud before cloud switch
- (desktop-web) recover invited cloud on push arrival

### Bug Fixes

- (desktop-web) block a second cloud switch during recovery
- (desktop-web) guard empty cloud id and cover sentinel retry

### Documentation

- (desktop-web) document invited-cloud recovery on the cloud rail

### Refactor

- (desktop-web) share owned-cloud set and relay sentinel

## [2026-10-14] - No version updates

### Features

- (web,desktop-web) draw bold, italic, strike and quotes on the web as on desktop (ADR-0201)

### Bug Fixes

- (web-ui-kit) let code blocks and inline code take their tint from the bubble

## [2026-10-14] - root@0.103.0, @chatic/web@0.72.0

### Features

- (web) flatten message text on search, delete-confirm and place manage rows, not raw markup

## [2026-10-14] - No version updates

### Bug Fixes

- (web/channels) close a fence at a backtick run as long as its opening, as desktop does

## [2026-10-14] - root@0.102.0, @chatic/desktop-web@0.31.0

### Features

- (desktop-web) break quiet hours for record-named mentions
- (desktop-web) count mentions-only mentions in dock and dots
- (desktop-web) title mention banners by kind

### Documentation

- (adr) record mention banner titles and dock counting

### Refactor

- (desktop-web) read the everyone flag through isMentioningViewer
- (desktop-web) hoist banner viewer, share snooze predicate
- (desktop-web) share mention predicates, single kind evaluation

### Other

- test: (desktop-web) cover the snooze label states and cross-cloud quiet hours
- test: (desktop-web) cover numeric everyone record, off-mode silence, locale titles

## [2026-10-14] - No version updates

### Bug Fixes

- (data) end the readiness watch when its first report already released the cloud

## [2026-10-14] - No version updates

### Features

- (data,app-runtime,web,perf) time how state writes reach the server as state_outbox (ADR-0200)

## [2026-10-14] - root@0.101.1, @chatic/desktop-web@0.30.1

### Other

- test: (app-runtime) let the room's one-each queue take the preparation turn first
- test: (desktop-web) give the first inline-edit open room for a cold editor chunk

## [2026-10-14] - root@0.101.0, @chatic/desktop-web@0.30.0

### Features

- (desktop-web) tell mentions-only from off in the channel list
- (desktop-web) follow the notify level set on another device
- (desktop-web) judge a received mention by the message's record
- (desktop-web) offer an everyone row in the @ list of a channel
- (desktop-web) send who was picked from the @ list with the message

### Bug Fixes

- (desktop-web) draw the mentioned-me mark as a filled pill
- (desktop-web) keep the mention when a failed message is sent again

### Documentation

- (adr) record how the desktop sends and reads the mention record

## [2026-10-14] - No version updates

### Bug Fixes

- (data,web,desktop-web) undo a refused first name, and send settings another device changed
- (data,app-runtime,web,desktop-web) show state writes at once and queue them for the socket

### Other

- test: (app-runtime) read an outbox refusal by the errorCode the socket layer recovers

## [2026-10-13] - root@0.100.0, @chatic/desktop-web@0.29.0

### Features

- (desktop-web) scope the Threads pane to the active place (ADR-0198)

## [2026-10-13] - root@0.99.0, @chatic/web@0.71.0

### Features

- (web) leave and delete a place from its information screen, per the design (ADR-0197)
- (web) let a member leave a place and its owner remove members (ADR-0197)
- (app-runtime) clear the place selection without a switch
- (data,app-runtime) leave a place and remove a member through place.leave

### Bug Fixes

- (data,app-runtime) drop deleted places from the list and tell a deleted place apart

## [2026-10-13] - root@0.98.0, @chatic/desktop-web@0.28.0

### Features

- (desktop-web) reorder the place rail by dragging its tiles
- (desktop-web) reorder the cloud rail by dragging its tiles

### Bug Fixes

- (desktop-web) offer no skip links while the sidebar drawer is open

### Other

- test: (desktop-web) cover the click after a rail drag on the place rail

## [2026-10-13] - root@0.97.0, @chatic/desktop-web@0.27.0

### Features

- (desktop-web) list the threads I take part in, in a Threads pane

### Documentation

- record the device-local thread list on desktop (ADR-0196)

## [2026-10-13] - root@0.96.2, @chatic/desktop-web@0.26.2

### Bug Fixes

- (desktop-web) keep a muted channel off the place and cloud dots

## [2026-10-13] - root@0.96.1, @chatic/desktop-web@0.26.1

### Bug Fixes

- (desktop-web) keep the composer and shell usable in a narrow window

## [2026-10-13] - root@0.96.0, @chatic/web@0.70.0

### Features

- (web) chip the mentions on a thread root, which has no bubble behind them
- (web,desktop-web) write the everyone mention in the UI's language, not as @channel

## [2026-10-13] - No version updates

### Features

- (desktop-web,web) offer every place member in the invite pickers (ADR-0195)
- (data,app-runtime) read a place's members and load their profiles by id

### Chores

- (deps) bump chatic sockets sdk for place.list-user

## [2026-10-13] - root@0.95.0, @chatic/desktop-web@0.26.0

### Features

- (desktop-web,web) send labelled links from Slack's link dialog
- (desktop-web) lay the composer out in Slack's three rows
- (desktop-web) open a code block on typed and pasted fences

### Bug Fixes

- (desktop-web) drop the CRLF around a fenced code body
- (desktop-web) read fence language tags and long fences in messages

## [2026-10-13] - root@0.94.1, @chatic/web@0.69.1

### Bug Fixes

- (web) print the place name bare in profile titles, not wrapped in <>

### Documentation

- (adr) quote the place profile titles with {{place}}, not <place>

## [2026-10-13] - root@0.94.0, @chatic/web@0.69.0

### Features

- (web) draw mentions in brand colours, mine by its text when it has no record
- (web) highlight only a mention of me in the brand colour, others in blue
- (web/home) mark mentions-only rooms with an @ glyph and an unread mention of me with @me

### Other

- style: (web) soften the highlight behind a mention of me

## [2026-10-13] - No version updates

### Bug Fixes

- (app-runtime) give a refused socket request its server errorCode back (ADR-0194)

## [2026-10-13] - root@0.93.0, @chatic/desktop-web@0.25.0

### Features

- (desktop-web) show seen by all once everyone has read, not a count
- (web,web-ui-kit) show read • unread, or all read, on group messages

## [2026-10-13] - root@0.92.1, @chatic/desktop-web@0.24.1

### Bug Fixes

- (desktop-web) ignore a Google sign-in link sent again

## [2026-10-13] - root@0.92.0, @chatic/desktop-web@0.24.0

### Features

- (config) turn desktop Google and phone sign-in on in production
- (desktop-web) one guest card on the hub, calmer phone button
- (desktop-web) tidy the phone sign-in form's edges
- (desktop-web) say who a Google sign-in landed as, name new accounts
- (desktop-web) keep a failed Google link on the account hub card
- (desktop-web) wait for the browser after starting a Google sign-in
- (desktop-web) link Google to a signed-in account from the hub
- (desktop-web) put phone sign-in ahead of Google
- (desktop-web) sign in with a phone number on desktop
- (desktop-web) add the phone-number sign-in state machine
- (desktop-web) show how the account signs in on the account hub
- (desktop-web,app-runtime,data,http) link the guest on OAuth login

### Bug Fixes

- (desktop-web) show the signed-in toast once
- (desktop-web) show the new-account stop before the first-run tips
- (desktop-web) close the races around a pending Google sign-in
- (desktop-web) point a failed browser hand-off back to the app
- (desktop-web) wait for the relay socket before the first phone send
- (desktop-web) let an edited code resubmit after a failed check
- (desktop-web) show a UUID-named account as unnamed on the hub

### Documentation

- (desktop-web) record the phone sign-in invited-cloud check

### Refactor

- (shared) move phone-number helpers into @chatic/shared/phone
- (desktop-web) give the Welcome sign-up note a generated id
- (web,app-runtime) remove the web OAuth callback page

### Other

- test: (desktop-web) expect the guest link option on a signed-in login

## [2026-10-13] - root@0.91.0, @chatic/web@0.68.0

### Features

- (web) draw mentions in DoU brand colours and open the member's profile from one
- (web) draw member mentions, delete a picked name whole on backspace, drop the @ button
- (web) mention people from an @ list and pick a notification level, not on/off (ADR-0191)
- (data,app-runtime) carry a picked mention on the send, its retry and the pending image row

## [2026-10-13] - root@0.90.2, @chatic/web@0.67.2

### Bug Fixes

- (web) leave a room I am not in by rewinding onto home, not by stacking a second home

## [2026-10-13] - No version updates

### Bug Fixes

- (web/subscription) show the purchase confirmation instead of redirecting to the plan list

## [2026-10-13] - No version updates

### Bug Fixes

- (data) stop a first read from reaching a subscription that already ended

## [2026-10-12] - No version updates

### Bug Fixes

- (web/home) re-read a failed cloud catalog when the relay verifies, not only when the sheet opens
- (app-runtime) refresh relay credentials once the socket verifies, not from a handshake-era memo

## [2026-10-12] - No version updates

### Features

- (web,data,app-runtime,web-ui-kit) show how far a sending attachment has gone, not a spinner

## [2026-10-12] - No version updates

### Refactor

- (mobile) remove SimpleWebView, unused since ModalScreen went
- (mobile) remove ModalScreen, the native half of the retired modal bridge flow
- (app-messages,bridges) retire six requests no web build sends and no shell answers

## [2026-10-12] - No version updates

### Bug Fixes

- (desktop) answer the SavePreference that @chatic/theme posts, not NOT_FOUND
- (bridges) list the handlers a host registered in the handshake, and answer ping

### Documentation

- (adr) record that the handshake lists what the shell answers (ADR-0186)

## [2026-10-12] - root@0.90.1, @chatic/web@0.67.1, @chatic/landing@0.5.5, @chatic/desktop-web@0.23.1

### Documentation

- (adr) test the web end to end inside a fake native shell (ADR-0180)

### Other

- build: (web-e2e) add install, ui and headed scripts that run from the repo root
- ci: run the web e2e suite in verify when web-e2e or the mobile injection script changes
- test: (web-e2e) run the web inside a fake native shell in a real browser, not only in jsdom

## [2026-10-12] - No version updates

### Refactor

- (desktop) build the main process's own pushes in an electron-free module

### Other

- test: (mobile,desktop,app-messages) check what each shell pushes against the vocabulary

## [2026-10-12] - No version updates

### Features

- (web,mobile) let the phone send and save a zip archive, not only desktop (ADR-0187)

## [2026-10-12] - root@0.90.0, @chatic/desktop-web@0.23.0

### Features

- (desktop-web) read the terms and privacy policy in the account hub
- (desktop-web) list a cloud places behind an explicit switch
- (desktop-web) manage owned clouds from the account hub
- (desktop-web) open an account hub with profile edit
- (desktop-web) read the relay account through its own gateway
- (desktop-web) manage a place channels in bulk
- (desktop-web) edit a place description from its dialog and settings
- (desktop-web) open a settings page for each place
- (desktop-web) send place-bound invites with a link dialog
- (desktop-web) watch a sent invite with cancel and reissue
- (desktop-web) send contact invites from the channel row menu
- (data,desktop-web) refresh background-place channels on push too
- (desktop-web) scope message search to the open channel
- (data,app-runtime,desktop-web) refresh one channel on push, not the whole list

### Bug Fixes

- (desktop-web) give the emoji picker tabs accessible names, not just hover hints
- (desktop-web) keep a failed invite cancel on screen instead of closing silently
- (desktop-web) hide the invite countdown once it is declined
- (desktop-web) fix crashes and layout bugs found in manual testing
- (desktop-web) address PR review findings across push, invites, feed
- (desktop-web) say when channels could not be searched instead of a false no-match
- (desktop-web) name a failed launch-at-login write instead of a silent flicker
- (desktop-web) announce mark-as-read sync failures instead of swallowing them
- (desktop-web) surface a failed older-history page with a retry row
- (desktop-web) fail the onboarding retry at once when its sync fails
- (desktop-web) announce notify-pref sync failures instead of swallowing them
- (desktop-web) surface a stale member roster with retry instead of hiding it
- (desktop-web) keep panel Escape working where :has() selectors throw
- (desktop-web) keep the dialogs mounted when the sidebar filter matches nothing
- (desktop-web) serve shared favicons and manifest like web does
- (desktop-web) keep the list fallback for pushes that name no channel

### Documentation

- (desktop-web) note the reaction rejection as past dev behavior

### Other

- test: (desktop-web) pin owner gating for rename/delete/kick visibility
- perf: (desktop-web) wake a pending message row once at its stuck deadline, not every 5s
- perf: (desktop-web) skip the unread re-pull for the channel reading live
- perf: (desktop-web) window the message feed so long channels mount a viewport, not a history
- perf: (desktop-web) load the message editor chunk after the feed paints, not before it
- test: (data) cover refreshOne against a just-left channel

## [2026-10-08] - root@0.89.0, @chatic/desktop-web@0.22.0

### Features

- (desktop-web,data) delete a place from its rail tile, server first
- (desktop-web) edit a place's name and photo from its rail tile
- (desktop-web) offer a new place to admins, not to every owner

### Bug Fixes

- (desktop-web) keep the channel "+" in a place with no channel yet
- (desktop-web) read the dev sign-in address from the token's loginId
- (desktop-web) keep the dev sign-in list shut without a build stage
- (data,desktop-web) take back a field a refused place update added

## [2026-10-08] - root@0.88.0, @chatic/desktop-web@0.21.0

### Features

- (desktop-web) give a new place a photo and open my profile in it
- (desktop-web) make a place from the place rail, not only the phone

## [2026-10-08] - No version updates

### Features

- (web,web-ui-kit) send files with a caption, keep each room's draft, open a sender's profile
- (mobile) offer every server format in the files picker, limited by its own kind

## [2026-10-08] - No version updates

### Bug Fixes

- (desktop-web/profile) read the account card from the relay session

## [2026-10-08] - root@0.87.2, @chatic/desktop-web@0.20.4

### Bug Fixes

- (desktop-web) take a sign-in link only with the nonce this app sent

### Documentation

- (desktop-web/auth) stop claiming the relay code is single-use

## [2026-10-08] - root@0.87.1, @chatic/desktop-web@0.20.3

### Bug Fixes

- (desktop-web) register the device before social login starts

## [2026-10-08] - root@0.87.0, @chatic/web@0.67.0

### Features

- (web-ui-kit) let a host drive the attach panel's slide, and hold the recent row's place
- (web) attach from a panel under the composer, with picks and a caption (ADR-0179)
- (web-ui-kit) put the attach menu under the composer and make the picker's rows slide
- (data,app-runtime) carry a caption on a photo message
- (web,config) edit picked photos before sending, and send them as one or one each (ADR-0179)
- (web-ui-kit) add a photo editor and an edit row on the photo grid
- (app-runtime) send picked files as one message each when asked, in pick order

### Bug Fixes

- (web) slide the attach panel and the composer in the same frame, and keep picks in sight

### Documentation

- (ui-kit) name the photo grid footer and the photo editor among the toast-lift bars

## [2026-10-08] - No version updates

### Features

- (web/channels) stack a sent message onto the room list instead of popping it in

## [2026-10-08] - No version updates

### Features

- (perf,app-runtime,web) measure socket requests and attachment sends by type (ADR-0181)

## [2026-10-08] - root@0.86.3, @chatic/desktop-web@0.20.2

### Bug Fixes

- (desktop-web) re-read a failed cloud list when the relay verifies

## [2026-10-08] - No version updates

### Bug Fixes

- (block-kit,web) open a block kit card's links in the os browser, not over the app

## [2026-10-08] - root@0.86.2, @chatic/web@0.66.1

### Features

- (data,perf,app-runtime,web) split a room sync's fetch from its cache write

### Documentation

- (adr) number the room-entry fetch decision 0176, not 0164

### Other

- perf: (app-runtime,web) send a room's feed request at the tap, once per entry (ADR-0176)
- perf: (web) preload the room route chunk once the app is idle

## [2026-10-08] - No version updates

### Features

- (perf,web,app-runtime,mobile) time message sends, socket verification and the first screen

## [2026-10-07] - No version updates

### Bug Fixes

- (web/channels) send on enter when a mouse or trackpad drives the page, not by user agent alone

## [2026-10-07] - No version updates

### Bug Fixes

- (web/home) title a nameless invited cloud by its owner, not its raw cloud id

## [2026-10-07] - root@0.86.1, @chatic/desktop-web@0.20.1

### Bug Fixes

- (desktop-web) show my place nickname without a reload

## [2026-10-07] - root@0.86.0, @chatic/desktop-web@0.20.0

### Features

- (desktop-web) show a group channel's id in settings, with copy

## [2026-10-07] - No version updates

### Other

- perf: (mobile) answer iOS previews just above 352 px from the stored rendition, not the original

## [2026-10-07] - root@0.85.1, @chatic/desktop-web@0.19.5

### Bug Fixes

- (desktop-web) hide cloud delete on a cloud that cannot be opened

## [2026-10-07] - No version updates

### Features

- (web,web-ui-kit) manage clouds as one list and one tree per cloud (ADR-0175)

## [2026-10-06] - root@0.85.0, @chatic/web@0.66.0

### Features

- (web) let go of photo grid previews far from the screen
- (web) page the photo grid by offset and size its previews to the tile (ADR-0174)
- (web-ui-kit,config) virtualize the photo grid, pin its header, add fast scroll and pinch
- (mobile) answer square previews at the asked size and pages cut by offset (ADR-0174)
- (app-messages) ask for previews at the tile size and pages by offset

## [2026-10-06] - root@0.84.0, @chatic/web@0.65.0

### Features

- (web) confirm a tier change before the store opens; a downgrade picks its clouds (ADR-0173)
- (web-ui-kit) add the subscription status banner, product card, info rows and radio card
- (http,data,web) record the clouds a downgrade gives up through the drops call

### Bug Fixes

- (web) change a subscription only on the store that bills it (ADR-0173)
- (web) drop the empty strip under the subscription card when there is nothing to say

### Other

- test: (web) walk the subscription screens through every membership state

## [2026-10-06] - No version updates

### Features

- (web,web-ui-kit) pick videos from the photo grid and draw the first frame of a posterless video
- (mobile) list library videos, keep a picked one, and read a received video's frame (ADR-0171)
- (shared,app-runtime) send a browser-picked video with a poster the browser draws (ADR-0172)
- (app-messages,bridges) add grid videos and received-video frames to the bridge contract

## [2026-10-06] - No version updates

### Bug Fixes

- (app-runtime,web) switch the session back to the selected place (ADR-0170)

## [2026-10-06] - root@0.83.2, @chatic/desktop-web@0.19.4

### Bug Fixes

- (desktop-web) read encoded invite links, refuse relay ones

## [2026-10-06] - root@0.83.1, @chatic/web@0.64.1

### Bug Fixes

- (web) enter an owned cloud as the owner when accepting its invite (ADR-0169)
- (app-runtime) re-issue an owned cloud held as its invitee, not replay the invite token

## [2026-10-06] - No version updates

### Features

- (web,adr) take international numbers in the cloud invite, not korean ones only (ADR-0168)

## [2026-10-06] - No version updates

### Bug Fixes

- (app-runtime) drop the selected place when an invite re-enters the current cloud

## [2026-10-06] - No version updates

### Features

- (bridges,perf,web) time sampled bridge requests before splitting the bridge (ADR-0167)

## [2026-10-06] - No version updates

### Bug Fixes

- (web/channels) let the page's files input pick HWP and HWPX on iOS, not only the other five

## [2026-10-02] - No version updates

### Bug Fixes

- (shared,web-ui-kit) keep the glass header opaque through the page slide (ADR-0164)
- (web/channels) load older history before the reader reaches the top, not at it

## [2026-10-02] - No version updates

### Features

- (web,config) show phone sign-in in production, not only in dev builds (ADR-0163)

## [2026-10-02] - root@0.83.0, @chatic/web@0.64.0, @chatic/desktop-web@0.19.3

### Features

- (web/home) ask for a missing place profile with a banner, not only the header (ADR-0162)
- (web) ask for a place profile where a person enters a place, from inside it (ADR-0142)

### Bug Fixes

- (desktop-web) name the place selected at the time of a profile save, not the first one
- (data) save a place profile where it can land, and create its row on the first write

### Documentation

- (adr) renumber the place-profile adr to 0161, not the 0142 develop already holds

## [2026-10-02] - No version updates

### Features

- (ui-kit,web,web-ui-kit) move the snackbar to the bottom, swiped down to dismiss (ADR-0160)

## [2026-10-02] - root@0.82.0, @chatic/web@0.63.0, @chatic/landing@0.5.4, @chatic/desktop-web@0.19.2

### Features

- (web) play, save and share videos in the viewer, and open or save documents in the app
- (web-ui-kit) turn the image viewer into a media viewer that plays videos
- (mobile) relay the attachment picker, open and save, registered only where native has them
- (mobile/android) pick, keep and check chat videos and documents, and open or save a download
- (mobile/ios) pick, keep and convert chat videos and documents, and open or save a download
- (web) send videos and documents from the app's picker, and show documents as cards
- (web-ui-kit) draw a message's videos among its photos, and its documents as cards
- (data,app-runtime,app-messages) split media from documents, pull picked photos one by one
- (app-messages,bridges) declare the attachment picker, video prep, open and save
- (app-runtime) send shell files, converting a shell video before the sequence
- (data) judge and send shell files, across all twelve formats

### Bug Fixes

- (app-runtime,web) wait for the room's socket before an attachment send starts
- (mobile/android) answer a prepared video by its written path so its upload is allowed
- (web) stack a message's document cards instead of setting them side by side

### Documentation

- record the shared media viewer and document cards (ADR-0159), renumber ADR-0157 to 0158
- record how mobile picks, keeps and sends videos and documents (ADR-0157)

## [2026-10-01] - No version updates

### Features

- (web-ui-kit,web) fill a ticking DoU gauge on the home pull, refreshing on the fill (ADR-0157)

## [2026-10-01] - No version updates

### Features

- (web,app-runtime) time each step of a push's switch, not only its end

## [2026-10-01] - No version updates

### Bug Fixes

- (web/invite) stop the accept screen flashing black on iOS as it opens

## [2026-10-01] - No version updates

### Bug Fixes

- (web/channels) draw header photos from the place profile only, not the account avatar

## [2026-10-01] - No version updates

### Bug Fixes

- (web,app-runtime,app-messages) enter an invited cloud with the invite login answer (ADR-0156)

## [2026-10-01] - root@0.81.0, @chatic/web@0.62.0

### Features

- (web) save or share chat photos from the image viewer
- (web) download through the native shell, apart from the upload catch-up
- (web-ui-kit) give the image viewer a bottom bar for the host's buttons

### Documentation

- (web) document save and share in the image viewer (ADR-0155)

## [2026-10-01] - No version updates

### Bug Fixes

- (web,app-runtime) stop polling a profile the place does not have, and logging it as an error

## [2026-10-01] - No version updates

### Bug Fixes

- (web,mobile,app-messages) show the launch splash once, held until the web paints (ADR-0154)

## [2026-10-01] - root@0.80.1, @chatic/web@0.61.1

### Features

- (mobile) read the photo library from MediaStore on Android too (ADR-0150)
- (mobile) read the photo library natively on iOS for the in-app picker (ADR-0150)

### Bug Fixes

- (web) give the photo-library calls timeouts for what they wait on, not 15s

### Other

- test: (mobile) cover where the router registers the photo-library messages

## [2026-10-01] - root@0.80.0, @chatic/web@0.61.0

### Features

- (web) drop the cloud 1:1 from mobile, and from its unread counts (ADR-0153)

## [2026-10-01] - No version updates

### Features

- (mobile) save a downloaded image to the photo library or share it as a file
- (mobile) download into a folder the shell owns, keeping a file only for a 2xx
- (app-messages,bridges) let StartFileTransfer download, and add SaveToPhotoLibrary and ShareFile

### Documentation

- (mobile) document native downloads and media export (ADR-0152)

### Other

- test: (scripts) serve download scenarios from the transfer test server

## [2026-10-01] - root@0.79.0, @chatic/web@0.60.0

### Features

- (scripts) let the test push tool send any body loc key, not only the text one
- (web) preview an attachment-only chat by its kind, not always as a photo
- (mobile) push an attachment-only chat as what it carries, not {0} (ADR-0151)

## [2026-10-01] - root@0.78.1, @chatic/desktop-web@0.19.1

### Bug Fixes

- (desktop-web) offer Delete on a file-only reply in a thread

## [2026-10-01] - No version updates

### Bug Fixes

- (data,app-runtime) keep files a sent message left out

## [2026-10-01] - root@0.78.0, @chatic/web@0.59.0, @chatic/landing@0.5.3, @chatic/desktop-web@0.19.0

### Features

- (web) list the notes-to-self room with the cloud 1:1s
- (desktop-web) open sent PDFs and text files in an in-app viewer
- (desktop-web) name a sent image by the name the server kept
- (desktop-web) play videos and show documents in the feed
- (desktop-web,data) attach videos and documents in the composer
- (app-runtime,data) send a video or document as its original alone
- (data) know the twelve formats the server takes for a chat upload
- (desktop-web,data) name the attachment kind in previews and pushes

### Bug Fixes

- (data) give a large upload time in proportion to its size
- (data,desktop-web) read an upload slot's kind from one rule

### Documentation

- (adr) record ADR-0149, desktop draws PDFs with pdf.js
- record how desktop sends videos and documents (ADR-0148)
- (adr) record ADR-0147, desktop names the attachment kind

### Other

- build: (deps) take chatic-socials-api 0.26.903 and lemon-model 1.5.1

## [2026-09-30] - root@0.77.0, @chatic/web@0.58.0

### Features

- (web) list the notes-to-self room with the cloud 1:1s

## [2026-09-30] - No version updates

### Features

- (web/home) swipe a room row to pin, mute, leave or delete; feel the pull and swipe
- (app-messages,mobile,web) play haptics in the shell on the web's request (ADR-0146)
- (web-ui-kit) add SwipeActionRow, and let the pull indicator arm at the threshold

### Bug Fixes

- (mobile) ask iOS for the upload progress UI only once a transfer runs 3s (ADR-0145)

## [2026-09-30] - root@0.76.0, @chatic/desktop-web@0.18.0

### Features

- (desktop-web) pin the notes-to-self row to the top of DMs

### Bug Fixes

- (desktop-web) create the notes-to-self room on entering a cloud
- (desktop-web) draw my photo on the notes-to-self sidebar row

## [2026-09-30] - root@0.75.0, @chatic/desktop-web@0.17.0

### Features

- (desktop-web) offer notes-to-self on my own profile card
- (desktop-web) list notes-to-self in every place of a cloud
- (desktop-web) open notes-to-self from the new message picker

### Bug Fixes

- (desktop-web) file every self room in all places, relay included
- (desktop-web) offer the notes-to-self room once in quick switcher

### Refactor

- (desktop-web) drop the doubled place check in openSelf

## [2026-09-30] - root@0.74.2, @chatic/desktop-web@0.16.6

### Bug Fixes

- (desktop-web) raise the toast limit on mount, not on import
- (desktop-web) leave a space alone while a composition commits it
- (desktop-web) list the account's Self Channel in every place
- (ui-kit,desktop-web) keep sticky errors and stacking to desktop
- (data) keep the Self Channel that arrives with no place
- (desktop-web) call a cloud a cloud in the onboarding tips too
- (desktop-web) show focus on the OAuth hand-off and announce its state
- (desktop-web) keep create and join dialogs open while they submit
- (desktop-web) move through radio groups with the arrow keys
- (desktop-web) let the auth screen scroll instead of clipping the card
- (shared,web) announce the boot splash as a loading status
- (desktop-web,ui-kit) keep toasts under an open dialog, not over it
- (ui-kit,web,desktop-web) cap a centred dialog at the window height
- (ui-kit,web,desktop-web,admin-v2) require close and toast labels
- (desktop-web) stop spending the lime accent on identity marks
- (desktop-web) keep avatar initials at 4.5:1 on every hue
- (ui-kit,desktop-web) hold control edges and switch states to 3:1
- (ui-kit,desktop-web) keep error toasts until they are closed
- (desktop-web) stop the add-members toast printing server wire text
- (desktop-web) hide the place profile card when no place is selected
- (desktop-web) refuse invite links that name an unknown backend
- (desktop-web) show a rejected invite code instead of landing on home
- (desktop-web) read my place profile before drawing the place card
- (desktop-web) name a guest account "Guest", not by its UUID
- (desktop-web,app-runtime) hold the feed until a cold room loads
- (desktop-web) hold 1:1 rows until their people's names load
- (desktop-web) fit the thread composer and toolbar to a narrow panel
- (desktop-web) keep hints shut on focus handed back by a dialog
- (desktop-web) drop the double space after picking a mention
- (desktop-web) list me last in mention suggestions, not first
- (desktop-web) show read receipts on my latest block, not every one
- (desktop-web) stack the profile panel on the thread, not replace it
- (desktop-web) stop telling an owner with nobody that all are here
- (desktop-web) tell a full place from a failed channel create
- (desktop-web) say on Home where clouds and 1:1s are made
- (desktop-web) point a lapsed cloud at the mobile app, not a retry
- (desktop-web) say the profile card counts channels in common
- (desktop-web) explain an empty message search and offer channels
- (desktop-web) say channels, not messages, in the empty Home sidebar
- (desktop-web) call a cloud a cloud and tell its rail tiles apart
- (theme,desktop-web) follow the OS theme on first run and at runtime
- (desktop-web) show onboarding once per account, with tips it can use
- (desktop-web) list Home's rows when it has no place selected
- (desktop-web) focus the next room after a channel is deleted or left
- (desktop-web) refocus the nick field after a failed profile save
- (desktop-web) focus the composer when a dialog has no opener left

### Documentation

- (desktop-web) note that a removal from the drawer keeps focus there

### Other

- test: (desktop-web) align specs with the merged copy and hint rules
- perf: (desktop-web) re-render only the jumped-to block on a message jump
- perf: (desktop-web) stop holding first paint on the Pretendard CSS

## [2026-09-30] - No version updates

### Features

- (web/home) refresh home by pulling it down, through the background sync (ADR-0144)
- (web-ui-kit) add PullToRefresh, a scroll container that refreshes on a pull from the top

## [2026-09-30] - root@0.74.1, @chatic/desktop-web@0.16.5

### Bug Fixes

- (desktop-web) open the profile of a member mentioned by place nick

## [2026-09-30] - root@0.74.0, @chatic/web@0.57.0

### Features

- (web) invite into a place from contacts, as a room invite does (ADR-0139)
- (web) let a place owner invite someone into the place, not into a room (ADR-0139)

### Bug Fixes

- (web/invite) report a refused clipboard as a missed hand-off, not a failed invite

### Documentation

- (web/invite) record what a batch place invite does on the server, now that it is measured

### Refactor

- (web/channels) split the room invite's contact tab, link sheet and link view from its pages

## [2026-09-30] - No version updates

### Bug Fixes

- (ui-kit) keep dialog content inside the panel, not past it

## [2026-09-30] - No version updates

### Bug Fixes

- (shared,app-runtime) send a chat gif without a thumbnail so the room plays it (ADR-0142)

## [2026-09-30] - root@0.73.4, @chatic/web@0.56.1

### Bug Fixes

- (web) stop swiped-past photos from stalling the one on screen in the viewer

## [2026-09-30] - root@0.73.3, @chatic/desktop-web@0.16.4

### Bug Fixes

- (desktop-web) save and copy images past the HTTP cache, not from it

## [2026-09-30] - root@0.73.2, @chatic/desktop-web@0.16.3

### Bug Fixes

- (desktop-web) float toasts at the top as compact capsules
- (desktop-web) show connection loss in the banner, not the header

## [2026-09-30] - root@0.73.1, @chatic/desktop-web@0.16.2

### Features

- (desktop) check for shell updates every 30 minutes and on focus

### Bug Fixes

- (desktop-web) make the update banner readable
- (desktop,desktop-web) keep "Later" on the update banner

## [2026-09-30] - root@0.73.0, @chatic/web@0.56.0

### Features

- (web) resend the language choice to the shell on every native boot
- (mobile) follow the web's language choice in the shell and its push banners (ADR-0138)
- (web,config) carry the language choice to the shell the way the theme is
- (web,app-runtime,data) clear the local cache from settings, keeping invited clouds
- (web,config) follow the device language unless one is chosen in settings (ADR-0136)

## [2026-09-30] - No version updates

### Bug Fixes

- (web-ui-kit) stop a bottom sheet from sliding in again on every tap

## [2026-09-29] - No version updates

### Features

- (web/channels) let a photo take reactions and threads on long press, like text (ADR-0136)

### Bug Fixes

- (web/channels) draw a deleted thread root as a tombstone, not its surviving text

## [2026-09-29] - No version updates

### Bug Fixes

- (desktop,desktop-web) save images without a dialog on download all

### Documentation

- (adr) record desktop silent image saves as ADR-0137

## [2026-09-29] - root@0.72.2, @chatic/desktop-web@0.16.1

### Bug Fixes

- (desktop-web) load full pretendard files, not the unicode subset

## [2026-09-29] - No version updates

### Features

- (web-ui-kit) pinch, double-tap and pan to zoom the photo in the image viewer

## [2026-09-29] - root@0.72.1, @chatic/web@0.55.1

### Bug Fixes

- (web) open an invited room wherever leaving the accept screen lands, not only on home

## [2026-09-29] - root@0.72.0, @chatic/desktop-web@0.16.0

### Features

- (desktop-web) jump to the next unread channel with Alt+Shift+Down
- (desktop-web) retry and delete a failed image message
- (desktop-web,app-runtime) send composer images from desktop

### Bug Fixes

- (desktop-web) the smaller critique items (P3)
- (desktop-web) name the sender in search rows; drop press layers
- (desktop-web) take decoration off the tooltips, banner and toast
- (desktop-web) a panel that covers the chat now acts like it
- (desktop-web) one tab stop for the feed; reveal on focus too
- (desktop-web) fix the image tray, viewer and attach flow
- (desktop-web) hold text and focus tokens to AA, and test the pairs
- (desktop-web) banner an image message as a photo, not a blank line
- (ui-kit,desktop-web) return focus on close; one key, one layer
- (desktop-web) return a jump to where it left; name rooms as shown
- (desktop-web) load, save and copy only https image addresses

### Documentation

- (desktop-web,adr) document the chat critique work, and why
- (adr) record where desktop's image screens depart from Figma
- (adr) move the desktop image send decision to ADR-0126

### Refactor

- (desktop-web) share the composer's failure toast
- (data,app-runtime,web,testbed) one image send for every shell

### Other

- style: (app-runtime) brace the thumbnail switch from the web hook

## [2026-09-29] - No version updates

### Bug Fixes

- (web,web-ui-kit) keep the promo banner off and pulse the tier pill until home's data answers

## [2026-09-29] - root@0.71.0, @chatic/web@0.55.0

### Features

- (web) keep chat images by upload, not by signed address (ADR-0128)
- (web-ui-kit) draw a thumbnail under a loading original in the image viewer

## [2026-09-29] - No version updates

### Bug Fixes

- (web/home) keep home under an invited room, not replace it with the room

## [2026-09-29] - root@0.70.0, @chatic/desktop-web@0.15.0

### Features

- (desktop-web) open a composer link in a new window on click
- (desktop-web) show a typed URL as a link in the composer

## [2026-09-29] - root@0.69.0, @chatic/desktop-web@0.14.0

### Features

- (desktop-web) list a cloud's 1:1s when the cloud has no place
- (desktop-web) open a 1:1 from another person's profile card
- (desktop-web) start a 1:1 from the Direct messages section

### Bug Fixes

- (desktop-web) fall back to the cloud photo on a 1:1 sidebar row
- (desktop-web) show a 1:1 peer's place photo in the room and picker
- (desktop-web) open a new 1:1 at once and trim its roster loads
- (desktop-web) name a 1:1 row before its room is opened
- (data,web,desktop-web) return a new 1:1 when its answer has no place
- (mobile) gate the bridge and OpenURL to trusted origins and schemes
- (desktop-web) open no 1:1 whose cloud was left mid-call
- (desktop-web) list a cloud 1:1 in every place, not one place

### Refactor

- (desktop-web) pull the home screen's landing out for tests
- (desktop-web) share the section "+" and simplify via labels

### Other

- revert: (mobile) move the WebView trust gate to its own PR

## [2026-09-29] - root@0.68.0, @chatic/web@0.54.0

### Features

- (web) count each cloud off screen from its own cache, not under the active uid (ADR-0126)
- (app-runtime) announce each answered background delta, and let one cloud be asked by name

## [2026-09-29] - root@0.67.1, @chatic/web@0.53.1

### Features

- (web,web-ui-kit) swipe through a message's images in the viewer
- (web,app-messages) pick photos from an in-app grid where the app can list the library
- (web,data) attach photos from the chat composer and draw image messages
- (web-ui-kit) add the chat attach menu, photo grid picker and message image tiles

### Bug Fixes

- (web) declare the attach and photo picker tokens in the app, not only in the kit
- (web) show a sending image message from its thumbnails, not the full-size originals
- (web,web-ui-kit) read an image message again when its signed addresses have expired
- (web-ui-kit) give the attach and photo grid sheets the design's upward shadow

### Documentation

- (adr) picking a photo sends it, and the shell decides how it is picked (ADR-0123)

## [2026-09-29] - No version updates

### Features

- (app-runtime,web) keep every cloud off screen current with one delta a minute (ADR-0125)

### Bug Fixes

- (data) keep a sync cursor in its own graph's partition, not the selected one

## [2026-09-29] - No version updates

### Refactor

- (data) take the upload answers' types from lemon-model 1.5

### Chores

- (deps) lift the lemon-model pin to 1.5.0

## [2026-09-29] - No version updates

### Features

- (perf,web,app-runtime,mobile,data) trace a room open until its latest page is on screen

### Bug Fixes

- (mobile,perf) accept a well-formed trace name the app build does not know yet

### Other

- test: (web/channels) stub the room sync trace hook in the room page's hook mock

## [2026-09-29] - No version updates

### Features

- (app-runtime,web,desktop-web) send a chat to its own cloud, not the selected one (ADR-0122)

### Documentation

- (data) say a pending image send goes out on its graph's socket, not the active one

## [2026-09-29] - No version updates

### Features

- (web,shared,block-kit,desktop-web) read end-user copy from the app's locale, not Korean

### Documentation

- (adr) write tools in English and route user and QA copy through i18n (ADR-0122)

### Refactor

- (http,bridges,mobile) write thrown and logged messages in English, not Korean
- (testbed,block-kit-builder,desktop-web,scripts) write dev-tool copy in English
- (config) write registry titles and descriptions in English, not Korean
- (admin-v2) write the operator console's copy in English, not Korean
- (web/debug) give every debug panel screen a ko/en table, not hardcoded Korean

## [2026-09-28] - root@0.67.0, @chatic/web@0.53.0

### Features

- (data) read an image message back once it is sent, for its image addresses
- (testbed) send images from the chat room and log every step of the upload
- (web) send images through the shell's own PUT, and fail the rows a reload leaves behind
- (data,app-messages,app-runtime) send picked images as one message over a PUT port

### Documentation

- (adr,block-kit) drop other repositories' paths, branches and commits
- (adr,logger) drop private document paths from the docs
- (logger,block-kit,desktop-web) drop private document paths and PR numbers from comments
- (adr) an image send runs in the data layer, over a PUT port (ADR-0121)

### Chores

- (deps) bump chatic-sockets-lib to 0.5.4 and chatic-socials-api to 0.26.902

## [2026-09-28] - No version updates

### Features

- (perf,mobile,web) record traces in Firebase Performance and time room opens (ADR-0120)

## [2026-09-28] - No version updates

### Features

- (app-runtime) sign off a cloud slot pushed past the cap before tearing it down
- (app-runtime,web,desktop-web) keep a socket session open for every joined cloud (ADR-0119)

## [2026-09-28] - No version updates

### Features

- (web/channels) sort the contact picker, add a number line and a count, and fix iOS name search
- (app-messages,mobile) say whether a contacts read was denied, not only what it returned
- (web-ui-kit) give SelectableUserItem an optional second line under the name

## [2026-09-28] - No version updates

### Refactor

- (app-runtime,data,web,testbed) run each sync target on its own cloud's slot (ADR-0118)

## [2026-09-28] - No version updates

### Bug Fixes

- (web/home) fall back from a stored place once the list prunes it, not while it is uncached

## [2026-09-28] - No version updates

### Features

- (app-runtime) key socket auth by the slot's cloud, not the server kind (ADR-0117)

## [2026-09-28] - No version updates

### Refactor

- (app-runtime) point the active socket slot explicitly, not by what is bound (ADR-0116)

## [2026-09-28] - No version updates

### Refactor

- (app-runtime,data,web,desktop-web) key socket slots by cloud id, not by role (ADR-0115)

## [2026-09-28] - No version updates

### Features

- (web,config) remember which home sections are folded, not reset them on every mount

## [2026-09-28] - No version updates

### Bug Fixes

- (app-runtime) scope a sync target to the selected cloud, not the active socket

## [2026-09-23] - No version updates

### Bug Fixes

- (data,app-runtime,db) write a late answer into the partition that asked for it (ADR-0112)

### Documentation

- (web,app-runtime) stop saying a context override cannot reach the read path

### Refactor

- (data,app-runtime) remove the 24 repository methods nothing calls

## [2026-09-23] - No version updates

### Documentation

- (adr) give the agent-procedures decision ADR-0114, not a second 0104
- (adr,web) take the ADR number out of source comments, not repoint it
- (adr) renumber the cloud 1:1 ADR to 0113, not a second 0111

## [2026-09-23] - No version updates

### Features

- (web,data) open a 1:1 inside a cloud by naming a member (ADR-0111)

## [2026-09-23] - No version updates

### Features

- (shared,web,desktop-web) prepare a picked image for where it is going

## [2026-09-22] - root@0.66.2, @chatic/web@0.52.2

### Features

- (web/navigation) put a whole channel away when entering another one (ADR-0110)
- (web-ui-kit) swipe a bottom sheet down to dismiss it

### Bug Fixes

- (web) let a dropdown finish leaving before the page transition snapshots it
- (web-ui-kit) back the glass header while the frost has not composited yet
- (ui-kit) keep the slide-up dialog's durations, which animate-in/out was resetting

## [2026-09-21] - root@0.66.1, @chatic/web@0.52.1, @chatic/landing@0.5.2, @chatic/desktop-web@0.13.3

### Features

- (runtime) surface a refused channel so the room can say why, not wait

### Bug Fixes

- (web) only a 1:1 closes itself on the roster, never a group
- (web) close a room the reader is not in, because the server does not
- (web) a thread whose root is out of window stops, instead of offering to fetch it
- (web) answer a move into history I can no longer see, in one place
- (web) write the rejoin-window test comment in English
- (web) stop a 1:1 when the peer leaves, and keep a seeded name out of its title

### Documentation

- (adr) reverse re-entry is not blocked — measured, and ADR-0109 said otherwise
- record that the refusal path is inert while the server serves a 1:1 to a non-member
- (adr) record the one rule for a move into hidden history (ADR-0109)
- (adr) correct ADR-0068 and ADR-0039 against what the departure fix measured

### Refactor

- (runtime) restore reportStop's doc comment and pin the stop rule with tests

## [2026-09-21] - root@0.66.0, @chatic/web@0.52.0

### Features

- (web) route push and invite entry through the stack policy
- (web) let a route transition retire the in-app push banner
- (web) give "the app did nothing with that back press" a name
- (web) put the entry transition rules in one pure table

### Bug Fixes

- (web) count the encoded /i link as an invite entry path
- (web) judge "can we go back" on the router's index, not history.length

### Documentation

- (adr) record the navigation stack module and the router-index depth (ADR-0108)

### Refactor

- (web) give the navigation module one entry point
- (web) move the route stack and its observer into a navigation module

### Other

- test: (web) pin the overlay's back row against the judgement, not the snapshot

## [2026-09-21] - root@0.65.1, @chatic/landing@0.5.1

### Bug Fixes

- (landing) stop index.html deciding the reader's language, and align the English copy

## [2026-09-18] - root@0.65.0, @chatic/web@0.51.0, @chatic/landing@0.5.0

### Features

- (mobile) let Android open encoded invite links
- (web) answer /i on the web origin
- (mobile) convert encoded invite links to the webview route
- (landing) send encoded invite links on to the web
- (shared) decode the encoded invite link in one place

### Chores

- (landing) drop the incidental reference reordering

### Other

- test: (web) pin that /s and /i resolve to the same invite

## [2026-09-18] - root@0.64.3, @chatic/web@0.50.4

### Bug Fixes

- (web) never delete a 1:1, and name it the same way on every surface

## [2026-09-18] - No version updates

### Bug Fixes

- (web/home) refuse room creation with no active place, instead of writing it nowhere
- (web/home) read an empty list cache as unknown, not as an empty cloud

### Chores

- (web/home) name the chat section by its product noun, not the domain's

## [2026-09-18] - root@0.64.2, @chatic/web@0.50.3, @chatic/desktop-web@0.13.2

### Features

- (ci) gate Korean prose in source code comments

### Documentation

- (admin-v2,testbed) restructure both doc trees to the repo shape, in english
- (adr) repoint every citation the renumber left aimed at another decision

### Chores

- (desktop-web) quote glossary terms in ko.ts's docblock
- (web) translate last Korean code comment in i18n cache config
- (web) translate remaining Korean comments in debug feature
- (web,shared,bridges,app-runtime) translate more Korean comments
- (web,mobile,app-runtime,config,bridges) translate more Korean comments
- (app-runtime,web,mobile,db,config) translate more Korean comments
- (testbed,scripts,landing,mobile,app-runtime) translate more Korean comments
- (web,app-runtime,web-ui-kit,admin-v2,mobile) translate more Korean comments
- (web,app-runtime,app-messages,bridges,mobile) translate Korean comments to English

### Other

- ci: (docs) read the language in verify, not just the links
- ci: (docs) read the doc links in verify, and fix an ADR number for good

## [2026-09-17] - root@0.64.1, @chatic/desktop-web@0.13.1

### Bug Fixes

- (desktop-web) make closing the onboarding tips stick across reloads

## [2026-09-17] - root@0.64.0, @chatic/desktop-web@0.13.0

### Features

- (desktop) localize the app menu and add a Go menu
- (desktop-web) ship a Korean bundle and follow the system language
- (desktop) add settings and help to the menu bar, undo removal
- (desktop-web) give every jump a way back

### Bug Fixes

- (desktop-web) keep closed onboarding closed across home remounts
- (desktop-web) remember places across restarts, and tidy small copy
- (block-kit) color links with a link token, not the accent ink
- (desktop-web) a welcome that says what it does, and honest labels
- (desktop-web) load the typeface, one lime, and quieter rails
- (desktop-web) one header contract, and 36px targets
- (desktop-web) speak the app language, and keep keyboard paths short
- (desktop-web) open thread hits, and give the empty home a way out
- (desktop-web) one product name, and links that are not the accent
- (desktop-web) unmount the shut drawer, localize the dialog close
- (desktop-web) route catch-up, teach the shell, thin the message strip
- (desktop-web) stop the UI overstating what it knows, and regroup
- (desktop-web) make the welcome screen a real door, logout a real exit
- (desktop-web) dialog arrows stay put, shell reflows at 200% zoom
- (desktop-web) move keyboard shortcuts from profile menu to settings
- (desktop-web) one dialog vocabulary, settings/profile on the scale
- (desktop-web) keyboard path through the feed, mentions, and targets
- (desktop-web) shortcut sheet everywhere, and the small polish items
- (desktop-web) settings, onboarding, banners and stale landings
- (desktop-web) finish the search and return paths
- (desktop-web) address review of the impeccable pass
- (desktop-web) stop the feed and viewer overstating what they know
- (desktop-web) bring the auth branch onto the design system
- (desktop-web) make destructive channel actions honest
- (desktop-web) one panel dismiss contract, and keyboard dead ends
- (desktop-web) meet the token contrast contract and retire raw hex
- (desktop-web) repair P0 crash, focus ring contrast, and search jump

### Refactor

- (desktop-web) share the dialog open-state store, trim exports
- (desktop-web) one wire-error classifier for invite and channels
- (desktop-web) name every type size and illustration hue

### Other

- perf: (desktop-web) restore feed memo barriers, lazy sidebar previews

## [2026-09-17] - root@0.63.2, @chatic/web@0.50.2, @chatic/desktop-web@0.12.6

### Bug Fixes

- (mobile) point the local-run hint at the doc that exists
- (web) make the delete confirm actually wait, and drop editing state on room change

### Documentation

- (adr) record keeping agent procedures in docs/ and the general language rule
- (agents) settle language, public surface, branch names and working order
- (agents) port the implement, commit and pr procedures into the repo
- correct three records that no longer match the code
- (agents) add the dou-review procedure

### Chores

- (web) write the new test comments in English

## [2026-09-17] - root@0.63.1, @chatic/web@0.50.1, @chatic/landing@0.4.5, @chatic/desktop-web@0.12.5

### Features

- (web,web-ui-kit) make the app width a phone-class upper bound, not a phone width

### Bug Fixes

- (web/channels) bring the last two chat widths onto the shared rules
- (web) raise the phone-class bound to 860 after measuring a real foldable
- (web) keep the two full-screen verify dialogs on the column
- (web) give long-form prose one reading measure, not the column
- (web/mypage) bring the cloud-delete confirm onto the one dialog width
- (web) stop small phones holding rows open with fixed widths
- (web/onboarding) measure the carousel against its container, not the viewport
- (web,ui-kit,web-ui-kit) give every notice dialog one width, declared once

### Documentation

- (adr) record why the notice dialog is 311 and not 288
- describe the app width as a phone-class bound, with an ADR

### Other

- test: (web-ui-kit) frame stories at five phone-class widths

## [2026-09-17] - root@0.63.0, @chatic/web@0.50.0, @chatic/landing@0.4.4, @chatic/desktop-web@0.12.4

### Features

- (web) let people edit and delete their own messages
- (data) own the message edit/delete predicates in the domain layer

### Bug Fixes

- (web) keep the delete confirmation reachable for a message with no spaces
- (mobile) make the local iOS/Android run actually work
- (data) stop deleting chats optimistically, and delete the broken rollback

### Documentation

- the edited marker never reaches the reader it exists for
- (web) correct why the other-client path went unverified
- correct the edited-marker behavior with what a live run measured
- (adr) record the message edit/delete decisions, and sync the module docs

### Other

- ci: (web) put apps/web in the test gate, with its 7 failures fixed

## [2026-09-17] - No version updates

### Features

- (web-ui-kit) toggle a collapsible section from its whole header row, not just the chevron

## [2026-09-16] - root@0.62.3, @chatic/web@0.49.5, @chatic/landing@0.4.3, @chatic/desktop-web@0.12.3

### Documentation

- repoint the doc paths PR #460 moved

## [2026-09-15] - root@0.62.2, @chatic/web@0.49.4, @chatic/landing@0.4.2, @chatic/desktop-web@0.12.2

### Bug Fixes

- rescue the deep-link assets from the deleted docs tree
- (web-ui-kit) fix the three story errors and type check stories again

### Documentation

- (onboarding) note deep-linking infra is deploy-only, not local dev setup
- (readme) add ONBOARDING.md and link to it from Environment Setup
- (agents) require English for docs, comments, commits, and PR title/body
- (github) drop Related Workflowy and add a Verification checklist to the PR template
- (agents) add review and result-document rules to the harness
- (adr) renumber the 9 duplicate ADR numbers to be unique
- (readme) sync the app/lib inventory, license badge, and architecture diagram
- (agents) add the stale-dist and nx-sync verification traps
- (agents) rewrite AGENTS.md as rules, not explanation
- (agents) remove the libs/data worked-example framing from AGENTS.md
- (agents) drop the four rules, the never-goes-in table and both skeletons
- (agents) point AGENTS.md at README.md for repo orientation
- (agents) fix a self-contradiction docs/infra/ left in the link rule
- (infra) rewrite the deep-linking README and finish the docs/ canon update
- move infra/deep-linking under docs/infra/
- (mobile) drop the stale korean/sendlogbatch caveat from the README
- (mobile) fix stale web-side theme references
- (mobile) rewrite the deeplink doc in english
- (mobile) rewrite the webview doc in english
- (mobile) rewrite the boot-metrics doc in english
- (mobile) rewrite the deploy doc in english
- (mobile) rewrite the push doc in english
- (mobile) rewrite the webview-debugging doc in english
- (mobile) rewrite the theme doc in english
- (mobile) rewrite the upload doc in english
- (mobile) rewrite the app-update doc in english
- (mobile) rewrite the service doc in english
- (mobile) rewrite the cache doc in english
- (mobile) rewrite the badge doc in english
- (mobile) rewrite the native-module doc in english
- (mobile) rewrite the boot-optimization doc in english
- (mobile) rewrite the local-run doc in english
- (web) rewrite the data flow and routing docs in english
- (web) rewrite the layout shell doc in english
- (adr) rewrite ADR-0032 through 0085 in english
- (web) rewrite the logging doc in english
- (web) rewrite the native bridge doc in english
- (web) rewrite the theme doc in english
- (web) rewrite the debug panel architecture doc in english
- (web) rewrite the stores doc in english
- (web) rewrite the directory structure doc in english
- (adr) rewrite ADR-0023 through 0031 in english
- (web) point the architecture index at the app readme
- (web) state the channel rules in the present tense
- (web) 스코핑 문서에서 철회된 설계를 걷어낸다
- (web) rewrite the channels readme as the group's entry point
- (adr) rewrite ADR-0006 through 0022 in english
- (web) rewrite the mypage group doc in english
- (web) rewrite the channel invite doc in english
- (web) 플레이스 문서를 README 하나로 합친다
- (web) rewrite the relay invite sender doc around the retire rule
- (web) merge the dm and self chat docs into one stereo doc
- (web) rewrite the relay invite accept doc against the code
- (web) rewrite the feedback group doc in english
- (web) rewrite the auth entry point and fold two files into it
- (web) merge the settings page and its dialogs into one doc
- (web) make the invite readme the group's map, not a pointer
- (web) rewrite the debug group doc and fold the entry gate into it
- (web) rewrite the international phone input doc in english
- (web) 구독 문서를 그룹 README 하나로 접는다
- (web) rewrite the reactions and threads doc against the code
- (web) 홈 README를 그룹 진입점으로 다시 쓰고 둘을 지운다
- (web) rewrite the phone verification doc in english
- (web) merge push crossover routing into the notifications readme
- bring the ADRs back into the repo
- (web) fold the three room documents into one chat-room doc
- (web) rewrite the account-linking contract in english
- (web) 생성 흐름 문서를 계획서에서 참조 문서로 바꾼다
- (web) rewrite the onboarding group doc in english
- (web) rewrite the push device-token doc as a shell adapter contract
- (web) 플레이스 프로필 문서 둘을 하나로 합친다
- (web) correct where the linked-credential state is read from
- (web) rewrite the channels data layer doc in english
- (web) 언리드 표시 문서를 웹이 소유한 범위로 줄인다
- (web) rewrite the account-linking screen doc in english
- (web) 홈 미리보기 문서를 현재 구현에 맞춘다
- (web) rewrite the account group entry point in english
- (landing) name the six packages the dependency table weighs
- (landing) give the public site its own canon
- (mobile) fold architecture into the readme and rewrite it in english
- (web) 서버 직통 금지 규칙에 확인 명령과 예외를 붙인다
- (web) 앱 루트에 README를 두고 docs 인덱스를 접는다
- (auth-sign) make the comments describe the code, not its history
- (web) rewrite the architecture entry point in english
- repoint what wp-9b moved, in markdown and in source comments
- (app-runtime) rewrite the data, http and push topics
- (app-runtime) rewrite the socket and sync topics
- (app-runtime) split the session hub and socket auth into topics
- (app-runtime) fold the architecture spec into the readme
- (bridges) rewrite the readme against the code it describes
- (app-messages) rewrite the readme as the module's canon
- (policy-content) document the versioning and delivery contract
- (ui-kit) write the module canon over the nx scaffold
- (theme) replace the nx scaffold with the shared-key contract
- (device-utils) replace the nx scaffold with the shell-globals contract
- correct three readmes my own later commits falsified
- remove the root docs tree and fold its canon into AGENTS.md
- (config) write the module canon, and drop the implementation log
- (logger) give the lib a readme and split its docs by subject
- (shared) describe the barrel that is left
- (http) fold the architecture doc into a README
- record wave 1 and the three findings that outgrew it
- (shared) write the module canon, and name what shared has become
- (web-ui-kit) rewrite the README around the ui-kit boundary
- (http) repoint the auth-sign link at its readme
- (db) fold the architecture doc into the README
- (auth-sign) fold the architecture doc into a readme
- record that the whole root docs tree is being retired
- make the README the entry point in every module
- set the module doc canon and plan the libs rollout

### Refactor

- (shared) remove the exports no consumer reaches

### Other

- test: (data) cover stableHash, SyncMetaRepository, and httpUserMapping
- ci: deploy an app when the libs it compiles in change
- build: (web-ui-kit) resolve the storybook typings by name, not by relative path
- build: (app-runtime) type check the 77 spec files
- build: (http) type check the spec project, and fix the mocks it caught
- build: (config) type check the spec project, and fix the fixture it caught
- test: (auth-sign) assert the signer ignores the global, not that it is absent
- build: (logger) type check the 21 spec files
- ci: type check web-ui-kit and web, and repoint the avatar links
- build: (shared) type check the test files
- build: (web-ui-kit) type check the 75 spec files
- build: (db) type check the tests
- build: (auth-sign) type check the spec files
- build: name every lib a workspace so nx can see their tests

## [2026-09-14] - root@0.62.1, @chatic/web@0.49.3, @chatic/desktop-web@0.12.1

### Refactor

- (data) make the caller name the site for explicit-sid writes
- (data) let the query decide the site filter, and type-check the tests
- (data) retire sid as a cache observer scope axis
- (data) drop the V2 suffix and the dead build scaffolding
- (data) flatten src/data one level up and split the docs by layer

### Other

- build: (admin-v2) build project references when type checking
- ci: gate every pull request, and point agents at each module's docs

## [2026-09-14] - No version updates

### Features

- (admin-v2/report-logs) give OS version and model their own facets
- (admin-v2/report-logs) filter the corpus by tag, version, route and device
- (logging) follow a push to the room, and close the web write-path gaps
- (logging) report disagreement, failed socket requests, and what was thrown away
- (logger) give entries one vocabulary, three masking axes, and a store that keeps them

### Bug Fixes

- (web/channels) make the header clearance scrollable content, not padding
- (web/channels) let a finger scroll the thread from on top of a bubble
- (admin-v2/report-logs) stop the corpus walk from running forever

### Documentation

- (adr) record the divergence-trigger and log-coverage decisions (ADR-0075)

### Refactor

- (admin-v2/report-logs) open the range by default and make refresh mean refresh

### Chores

- (mobile) bump app versions 0.24.2

## [2026-09-13] - No version updates

### Bug Fixes

- (ui-kit) space and size icons in the context submenu trigger

## [2026-09-13] - root@0.62.0, @chatic/web@0.49.2, @chatic/desktop-web@0.12.0

### Features

- (sidebar) slice 05 row context menu
- (desktop-web) move the selected row in place with Alt+Shift+arrows
- (desktop-web) drag-reorder sidebar sections persisted as ui.channelOrder
- (desktop-web) favorites move onto the shared ui.pinnedChannels record

### Bug Fixes

- (desktop-web) keep hidden pins and focus when reordering the sidebar
- (desktop-web) confine the cross-cloud push notify lookup to its cloud
- (desktop-web) pin @radix-ui/react-context-menu to 2.2.16
- (app-runtime) map @chatic/config subpaths in jest
- (desktop-web) review-05 round 3 — pin join-notify fallback, converge cross-cloud path
- (desktop-web) review-05 round 2 — restore package.json, converge notify resolution
- (desktop-web) review-05 — onRemoved selection regression tests, menu notify fallback
- (desktop-web) review-04 — restore typing-capture suite, pin fold+direction
- (desktop-web) review-03 — order applies by id, drag flag self-clears
- (web) restore null-scope pin guard, cover unpin toast, generalize shared jest mapper

### Documentation

- (adr) ADR-0083 — desktop favorites on place-scoped ui.pinnedChannels

### Refactor

- (shared) move place-scoped pin helpers from apps/web to libs/shared

### Chores

- (web) drop stale moved-to comments and a wrong logout note
- (repo) scope the package.json prettier override to CI-written files

## [2026-09-11] - No version updates

### Features

- (admin-v2/memberships) add date presets to override until field (044fd0)
- (http,app-runtime,admin-v2) report a server-refused session all the way to the app
- (admin-v2) lay the membership screen out like the log console, and let it switch stage
- (admin-v2) rebuild the log screen as a tracking console
- (admin-v2) rebuild the membership screen as a dark-only monitoring console
- (admin-v2,web) manage subscriptions from the console and let the override drive the app
- (shared,http,data) carry the admin membership console down the wire layers

### Bug Fixes

- (app-runtime,data,db,web) stop following the previous account after an account change
- (app-runtime) read the relay signature material from the server's own source

## [2026-09-11] - root@0.61.1, @chatic/web@0.49.1

### Features

- (web/channels) rebuild the emoji and thread screens to the Figma spec
- (web/channels,desktop-web) expand the emoji picker to 894 emoji
- (web-ui-kit) add reaction chip, thread summary, and sheet action

### Bug Fixes

- (web/channels) stop showing account UUIDs where a name belongs
- (web) drop the duplicate leftRoom key from the translation catalogues

## [2026-09-11] - root@0.61.0, @chatic/desktop-web@0.11.0

### Features

- (desktop-web) resizable sidebar and settings panel, slimmer rails

### Bug Fixes

- (desktop-web) replace native title tooltips with Radix hints

### Refactor

- (desktop-web) share the trailing-panel shell and rail width

## [2026-09-11] - root@0.60.0, @chatic/desktop-web@0.10.0

### Features

- (desktop-web) add wayfinding touches from Slack-class desktop chat
- (desktop-web) align shell and chat with DoU PC Figma, add image UI

### Bug Fixes

- (desktop-web) scan ui-kit and block-kit in tailwind content

### Documentation

- (adr) record ADR-0082 client-side message image seam

### Refactor

- (desktop-web) simplify the image UI after review

## [2026-09-10] - root@0.59.0, @chatic/web@0.49.0, @chatic/desktop-web@0.9.0

### Features

- (web) add experimental lab page with localized content
- (web) add copy actions and feedback to monitoring screens
- (web) show names and descriptions instead of dotted config keys
- (web) gate app-only screens in the shell through registry exposure rules
- (web) expose all screens as chips and remove two menu entries
- (web) add descriptions to route metrics
- (web) inspect route stack and trail in the debug screen
- (web) consolidate the debug screen catalog and resize the panel
- (web) finalize the deployment order and fix missing command names (stage 7)
- (mobile) remove the app debug UI (6,428 lines, stage 6)
- migrate the custom ZIP loader to the web and remove the configuration screen (stage 5)
- (web) distinguish version differences from failures and report settings save errors (stage 4)
- (web) add immediate log upload and the current settings screen (stage 3)
- (web) migrate the in-app purchase screen and remove SQLite backup and restore (stage 2)
- (web) add app icon, SMS, OAuth screens, and shared operation hooks (stage 2)
- (web,app-messages) migrate device controls to the web (stage 2)
- (web) add the deeplink sender screen and scheme parser (stage 2)
- (web) migrate push controls to the web and retire the upload test (stage 2)
- (web) migrate the boot records screen to the web (part of stage 2)
- (app-messages,mobile) add three bridge commands for the debug panel migration (stage 1.5)
- (config) record device state in logs (stage 7)
- (config) migrate desktop-web to the registry (stage 6)
- (config) absorb PREFERENCES and logUploadSwitch into the registry (stage 5)
- (config) wire the shell lane through a generic KV bridge (stage 4)
- (config) retire web-config from the four Vite apps that boot app-runtime (stage 3)
- (config) add envDefaultKey, adapter-passthrough facts, clear(), and a shared web env adapter
- (config) declare all 84 keys across 12 domains (stage 2)
- (config) build the registry, resolver, and store core (stage 1)

### Bug Fixes

- (config,web) read the debug entry code from the registry
- (app-runtime) restore logout storage cleanup

### Documentation

- (adr) record ADR-0080 implementation status and update stale comments
- (config) document that wiring the log kill switch changes nothing
- (web) close stage 2 and record CacheTestScreen observations
- (web) document the real barriers in the cache CRUD screen
- (config) document that the log upload kill switch is not wired
- (config) document registry bypass read paths
- (config) document screen placement guidance by surface
- (web) record stage 1 validation results and four new bridge commands
- (web) draft the debug panel migration specification (Proposed)
- (config,mobile) replace generic KV safety claims with the actual rationale
- (adr,config) record the remaining debug panel migration work
- (config,adr) include desktop-web as the final migration stage
- (config) draft the implementation specification (Proposed)
- (adr,spec) consolidate settings into a registry and move debug controls to the web

### Refactor

- (web) centralize panel copy actions and report their results
- (config) remove dead wiring left by web-config

### Chores

- (mobile) bump app versions to 0.24.1

### Other

- build: (config) align tsconfig project references with Nx sync

## [2026-09-08] - root@0.58.0, @chatic/web@0.48.0

### Features

- (app-runtime) register the push device once per install, not on every launch
- (web) surface cloud activation from the relay socket
- (app-runtime) pin a push subscription to one socket slot
- (mobile) send a linkless cloud push tap to the root on both platforms
- (mobile,i18n-mobile) land the cloud-activation push copy in four locale sets

### Documentation

- (adr) decide how the app receives the cloud-activation notification

### Chores

- (mobile) bump app versions 0.24.0

## [2026-09-08] - No version updates

### Bug Fixes

- (app-runtime) stop spending the relay session on an ambiguous expiry

### Documentation

- (adr) decide on one auth verdict and typed session signals

### Refactor

- (app-runtime) give each file kind a placement rule and lock it with a test
- (app-runtime) cut both engine cycles and lock their absence with tests
- (app-runtime) collapse the auth verdict, its notification and its guards

## [2026-09-08] - root@0.57.0, @chatic/web@0.47.0, @chatic/desktop-web@0.8.0

### Features

- (block-kit-builder) dark mode, a coloured payload, and panes you can drag
- (block-kit-builder) stage the message at a real client width
- (web) fold Block Kit bodies on every surface that is not the message
- (web) draw Block Kit messages instead of their payload JSON
- (block-kit-builder) make the builder work on a phone
- (block-kit-builder) reorder blocks by dragging, and redesign the templates
- (block-kit-builder) add Error, Attendance and Deployment templates
- (block-kit-builder) undo, redo, clear, and keep the message across reloads
- (block-kit-builder) edit the payload JSON and have the preview follow
- (block-kit-builder) add, remove, reorder and edit blocks from the rail
- (block-kit-builder) draw a block array as both a message and its payload
- (block-kit-builder) scaffold the builder app and its three-pane shell
- (desktop-web) render webhook cards from the server's blocks$ field

### Bug Fixes

- (web/search) keep an absent channel preview absent
- (web) read the link unfurl from what the message says, not its payload
- (desktop-web) mock the cloud catalog where it now lives
- (deploy) drop --acl public-read from the block-kit-builder sync

### Refactor

- (web) collapse the row's block derivation into one memo
- (block-kit) lift the chat block read priority into the shared lib
- stop exporting six types nothing outside their file names
- clean up the block-kit branch after review
- (block-kit) lift the block renderer into a shared lib

### Other

- build: (block-kit-builder) reference libs/theme, which the app already imports
- build: (web) sync the project reference libs/block-kit added
- ci: (block-kit-builder) announce the PROD deploy now that one is served
- ci: (block-kit-builder) deploy the builder from develop and main
- test: (block-kit) pin the three payload shapes nothing was asserting

## [2026-09-07] - No version updates

### Features

- (web/place,web/ui) step the place photo aside while someone types

### Bug Fixes

- (web/ui,web/mypage,web/place) let the glass bar own the notch inset

## [2026-09-07] - No version updates

### Features

- (web/channels,web-ui-kit) add people who are already here from the invite page (ADR-0075)
- (web,mobile,data) hide what happened before I rejoined (ADR-0067)
- (web/channels,web-ui-kit) give a 1:1 a way back and render what a message carries (ADR-0068)
- (web/place,web/home) raise the place limit and let a place introduce itself (ADR-0074)

### Bug Fixes

- (web/mypage) judge the MY hub by the account's role, not the session's
- (web,web-config,mobile) keep the invite flow off the wrong number and the wrong endpoint
- (web,web-ui-kit) align the form fields with their design

### Documentation

- (adr,web) record the place-member picker and open the invite doc for it (ADR-0075)

### Other

- style: (web-ui-kit) brace the two ifs that fail the repo's curly rule

## [2026-08-31] - root@0.56.0, @chatic/desktop-web@0.7.0

### Features

- (desktop-web) add channel members picked from my other channels

### Bug Fixes

- (desktop-web) refresh the "via" labels when a channel is renamed
- (desktop-web) translate the member list's loading label
- (desktop-web) move the add-members write out of the dialog
- (data) write invited members to the channel cache optimistically

### Documentation

- (adr) record the channel member-add decision and the join cursor move
- (desktop-web,data) say what isVerified actually decides now

### Refactor

- (data) keep the per-channel read cursor off the global user record
- (desktop-web) share one avatar-rows skeleton between both lists
- (desktop-web,data) flatten the add-members candidate assembly

## [2026-08-27] - No version updates

### Features

- (mobile,web,web-core,app-runtime) report boot, switches and vitals against the budget
- (logger) weigh a run against a performance budget, one session in ten

### Documentation

- (logger) resync the perf doc with the ports-and-factory shape
- (logger) describe the metric events and where they are measured
- (logger) decide to carry performance metrics on the log pipeline (ADR-0071)

### Refactor

- (logger,mobile,web) cut the only edge from perf to the transport
- (logger,mobile,web) let the queue count its own drops and have perf only read them
- (logger) split the perf reporter into ports, a class and a factory
- (logger) give the metric reporter a class and let it own its drop count

## [2026-08-27] - No version updates

### Features

- (web/mypage) give the signed-out hub the same card as a profile
- (web/mypage) split the MY hub into an identity root and a settings depth

### Bug Fixes

- (web/home) keep the create dialogs' name field visible over the keyboard

### Documentation

- (web/mypage) stamp the feature doc's last-updated date
- (web/mypage) sync the feature docs with the shipped depth split
- (web/mypage) plan the MY hub depth split

### Refactor

- (web/invite) drop the country flags from the phone field

### Other

- test: (web-ui-kit) drop the flag from the leading-slot fixtures

## [2026-08-25] - root@0.55.1, @chatic/web@0.46.1

### Bug Fixes

- (web/channels) hold the message action sheet at half a screen too
- (web/channels) hold both reaction sheets at half a screen
- (web/auth) take the social credential as a push, not as a 15s answer
- (web) show the room's name in the push banner without a `#`
- (web/debug) take the entry code in a text field instead of a digit pad
- (mobile/android) hand the whole foreground push payload to the web
- (web) report a thread as viewing its channel, not as leaving it
- (web) read the in-app banner's fields through the push payload merge
- (web/channels) open the full message from a thread's "view all"
- (web/channels) hold the emoji sheet at one height across categories

### Documentation

- (mobile) record the thread viewing rule and the push field contract

## [2026-08-25] - No version updates

### Features

- (web,admin-v2,mobile) give the pipeline something to carry and somewhere to land
- (logger,web,mobile,bridges) upload logs on a schedule instead of only with reports

### Refactor

- (logger,web,mobile) one store, three listeners, and an uploader that just ticks
- (logger,web,mobile) stop attaching logs to reports

### Chores

- (mobile) bump app versions 0.23.1

## [2026-08-20] - root@0.55.0, @chatic/web@0.46.0

### Features

- (web/mypage) add a rename entry point on the active cloud's row
- (web/home) upsell group rooms on relay, and stop the list asserting empty while it loads
- (web/subscription) restore the guide screen, bind emails after the fact, explain refused tiers
- (web-ui-kit,web) animate the friend picker's selection and make its banner tappable
- (web-ui-kit) add a non-interactive tier badge beside the tier button
- (web-ui-kit) let the brand mark follow the theme, and give the header a loading state
- (web,web-core) pin the account profile to relay, whichever cloud is active (ADR-0062)
- (web/onboarding) guide a new subscriber through cloud, place and profile
- (web/subscription) build the guide, login prompt and completion screens
- (web/subscription) show plan data instead of raw product ids, and add a debug screen
- (web/subscription) sell tier 1~5 and judge the cloud quota from the server
- (web) let a verify-email caller refuse with its own wording
- (web-core) add the call that provisions one cloud against a membership

### Bug Fixes

- (web,web-core) stop a cloud's own `error` column reading as a failed call
- (mobile/subscription) stop the purchase button freezing when the store never answers
- (web/subscription) let the server validate the receipt, and stop dry-running it in dev
- (app-messages) make `lastActivityAt` optional so libs/data builds again
- (web,ui-kit) cap the overlays at the app width, not just the screens
- (web) give every screen one width that fills the device and centres beyond it
- (web/subscription) clear the keyboard, widen the fields, and start new subscriptions at tier 1
- (web/subscription) take the price only from the store, never from the server
- (web/subscription) show the store's price, not dollars, wherever it is known

### Documentation

- (app-runtime) repoint the toast-pattern link at the renamed CloudManagePage
- (web/subscription) sync the feature docs with the shipped flow
- (web/subscription) document the tier and quota design
- (adr) source subscription tiers and the cloud quota from the server

### Refactor

- (web/subscription) one plan picker, one guest prompt, one benefits namespace
- (web/subscription) own the email verification the flow depends on

### Chores

- (mobile) bump app versions 0.23.0

### Other

- test: (web/unread) realign the tests and ADR-0048 with the code that shipped

## [2026-08-18] - root@0.54.1, @chatic/web@0.45.1

### Features

- (web,mobile,app-messages) show unread dots for inactive places and clouds (ADR-0056)
- (mobile) add the push marks bridge
- (web,web-ui-kit) render code blocks in chat messages

### Bug Fixes

- simplify chat preview reread handling
- unread sync scope for home badges
- (web/unread) adjust unread calculation for missing join.metaNo
- (web,data) mirror invite commands
- (web) correct unread derivation
- (web/home) sync the active site's chats while home is mounted
- (web/debug) mirror the shared observation into the out-of-tree overlay
- (mobile/ios) find cmake when the static server pod builds from Xcode
- (web/channels) keep a long code line from stretching the message bubble
- (web,data) order the home list by the last message, not my read cursor
- (web/auth) go back to the previous screen instead of replacing login
- (web/channels) stop the copy button swallowing the long-press cancel
- (web/auth) return to the screen the user came from after login
- (web) default the theme to light and restore it from the native shell
- (mobile) keep the theme from unsetting on cold start and resume

### Documentation

- (adr) mark the ADR-0055 home sort decisions as reverted
- (adr) record the web code block, home sort and login return decisions
- (adr) renumber the theme ADR to 0054

### Refactor

- (web/home) make the last-chat preview a pure cache read

### Chores

- (mobile) bump app versions 0.22.1
- (mobile) bump app versions 0.22.0

### Other

- perf: (web) dedupe the in-flight my-profile fetch across mounted hooks
- perf: (web) observe the active cloud's channels and read cursors once, app-wide
- perf: (web/channels) poll member profiles every 20s in a room, not every 5s
- perf: (web/channels) read the room's join rows from one subscription
- perf: (web,mobile,data) single-query last-chat previews and navigation grace (ADR-0057~0059)
- test: (mobile) repair the two suites that could not load their modules

## [2026-08-14] - No version updates

### Features

- (app-runtime,bridges,mobile) negotiate cache storage per domain contract version (ADR-0053)
- (data,mobile,web) give sent invites a local cache and native table (ADR-0052)
- (web/home) keep a live channel head for every cloud channel, not just the rendered ones
- (web/debug) fold inspection screens into the panel, and stop email login reloading
- (web/debug) read cache metrics in the overlay, and float a tool screen over the app
- (data) measure what a native cache call actually costs
- (app-runtime/data) route cache types the installed app cannot store to web storage
- (app-runtime) add requestSessionRefresh, the single credentials-refresh entry point
- (app-runtime,web) kick wedged sockets on foreground wake

### Bug Fixes

- (data,app-runtime) retire sync cursors when their data changes stores
- (app-runtime/data) store profiles natively now that the writer keeps them intact
- (data) wake only the observers a write actually affects
- (web/runtime) re-mint stale relay credentials once the relay socket verifies
- (web/invite) hand the waiting-screen poll to react-query so the relay gate holds
- (app-runtime/socket) clear a slot's auth flag when the transport leaves connected
- (web-core) seal lemon-web-core's auto-refresh out of the boot path
- (admin-v2) require a failure streak before the zombie logout, and notify the socket on logout
- (web-core/transport) stop retrying signature-invalid errors
- (app-runtime/socket) throttle expired-auth resume and close the disconnected re-register race

### Documentation

- (app-runtime/data) record the cache contract version design (ADR-0053)
- (cache) sync the cache docs with the post-ADR-0051 code
- (app-runtime/data) record the cache storage routing redesign (ADR-0051)
- (web/invite) record the invite-list local caching redesign as not started
- (audit) record the apps/web boot-credential regression and its fix
- (audit) keep reconnect unlimited by design, drop the give-up option
- (audit) mark Phase 2-2/2-3 implemented
- (audit) record the 2026-08 session-management audit and align stale auth comments

### Refactor

- (app-runtime,web) retire the web->native invite-cloud migration bridge
- (web/home) scope home's join/channel fetch to the active site only
- (app-runtime/data) drop the setChatCacheLimit shim for one configureDataRuntime call
- (app-runtime/data) retire the hot/cold vocabulary from the invite-cloud module
- (app-runtime/data) collapse cache storage selection into one routing table
- (data) delete the dead hot/cold 2-tier cache machinery
- (admin-v2) drive the session guard through requestSessionRefresh

### Chores

- (data) shorten the sync-cursor TTL to 5 minutes during the migration

### Other

- perf: (data,bridges,mobile) batch multi-id cache reads into one bridge round trip
- perf: (data) run one query per observer key, not one per observer

## [2026-08-14] - root@0.54.0, @chatic/desktop-web@0.6.0

### Features

- (desktop-web) show who has read a message

### Refactor

- (desktop-web) one read-state subscription per open channel

## [2026-08-14] - root@0.53.0, @chatic/desktop-web@0.5.0

### Features

- (desktop-web) read block messages on every surface, not just the feed
- (desktop-web) show Block Kit messages in the feed and in threads
- (desktop-web) draw a Block Kit message
- (desktop-web) read a Block Kit payload without trusting it

### Bug Fixes

- (desktop-web) keep a confirmation dialog the size of a question
- (desktop-web) ask about the message, not about its payload
- (desktop-web) space the elements of a Block Kit context line
- (desktop-web) keep the line breaks inside a Block Kit text object
- (desktop-web) decide a block payload by its content, not by contentType

### Documentation

- (specs) the Block Kit contract the server writes against

### Refactor

- (desktop-web) one definition of what counts as a Slack mark

## [2026-08-12] - root@0.52.0, @chatic/web@0.45.0

### Features

- (web-core) report what a failed request sent and what came back
- (admin-v2) symbolicate a report's stack, and catch admin's own errors
- (scripts) resolve a report's stack to source with one command
- (build) emit source maps everywhere and keep them out of the public bucket
- (web) widen error capture and persist the log buffer
- (web/debug) gate the hidden debug overlay behind an entry code
- (web-core) make an error report say what broke, where, and in which build
- (bridges) route report breadcrumbs through a LogSource
- (logger) unify the logging contract and preserve occurrence time

### Bug Fixes

- (app-runtime/socket) stop recording a request failure twice
- (web) hold the profile refresh until the socket is verified

### Refactor

- (data) send cache failures to the logger instead of the console
- (mobile) move logging onto the shared core and report native crashes

### Other

- ci: (deploy) pass the debug entry code through to the build

## [2026-08-11] - root@0.51.0, @chatic/web@0.44.0

### Features

- (admin-v2) show report attachments in the detail drawer
- (web) let feedback reports carry screenshots
- (web-ui-kit) add a photo attach field
- (web) replace the floating issue-report widget with a 의견 보내기 page
- (web-ui-kit) restyle the floating tab bar to the current bottom nav design
- (web-ui-kit) add a Textarea foundation for long-form input

### Bug Fixes

- (web/feedback) frost the notch strip above the feedback header
- (web) give the update banner its missing version strings

### Documentation

- (web/feedback) document photo attachment in the feature doc
- (adr) record how feedback photos are attached and sent
- (web/feedback) rewrite the issue-report feature doc for the feedback page
- (adr) replace the floating issue-report widget with a feedback page

## [2026-08-10] - root@0.50.2, @chatic/desktop-web@0.4.3

### Bug Fixes

- (desktop-web) open the thread when a reply's push is clicked
- (desktop-web,docs) stop the local-cursor cap from swallowing the fallback badge
- (desktop-web) keep the local read cursor authoritative under the netted count
- (desktop-web) stop emoji reactions from raising an unread badge

### Documentation

- (adr) record how unread is derived, and where the three clients disagree

### Refactor

- (desktop-web) give the notification deeplink one encoder and one thread-open rule
- (desktop-web,app-messages) tidy the unread derivation after the reaction fix

## [2026-08-10] - root@0.50.1, @chatic/web@0.43.1

### Features

- (web/runtime) clear the place cache once on app boot
- (web/place) add the read-only place information screen

### Bug Fixes

- (data/place) filter out the mistagged relay home place ('0000')
- (web/place) pin the relay place-info screen to the owner variant

### Refactor

- (web) extract useScrollRestoration as a shared hook

## [2026-08-10] - root@0.50.0, @chatic/web@0.43.0

### Features

- (web/home) uncap place and channel creation on dev-class builds
- (web/chat) skeleton the room while it loads, and fade the glass header in instead of popping it
- (web/chat) remember the room's scroll offset across every exit, not just a thread hop
- (web/invite) return to the room, not a stacked settings/invite trail, once the link is shared
- (web/auth) add a dev-only bypass to the phone-verification switches
- (web) let a development build type a non-numeric bypass code
- (web/invite) let a release app invite by link, not only by text
- (web/chat) finish the reaction and thread surfaces, and show deleted messages
- (web/channels) link URLs in chat messages and unfurl the first one
- (web-ui-kit) add the chat link preview card
- (mobile) add unfurlService and wire the og-metadata bridge handler
- (web/chat) route a reply push through the channel into its thread
- (web/chat) add emoji reactions and threads, and stop reaction events breaking the feed

### Bug Fixes

- (web/chat,data) reflect a kick in the local join and member caches
- (web) stop counting unread for places the user cannot reach
- (web/chat) stop badging members as pending invites
- (web) tell a departed member from a pending invite, and stop the phantom badge
- (web/chat) open a thread on its root message instead of a spinner
- (web) measure the floating chrome before the first paint
- (web/notifications) silence the in-app banner inside a thread, and give it a face

### Documentation

- (web/chat) record the reaction and thread refinements
- (chat-link-preview) add the ADR and the live architecture doc

### Refactor

- (web/home) fold the create-place flow back into the dialog, drop the mandatory profile step

### Chores

- (deps) bump chatic-socials-api for reaction types, drop the DomainChat casts

## [2026-08-06] - root@0.49.1, @chatic/web@0.42.1

### Features

- (web-ui-kit) give the place avatar its own placeholder
- (web/invite) keep the release app on SMS invites, and rebuild the friend picker
- (web-ui-kit) size the selected-friend strip to Figma's friend picker
- (web/invite) text a single invite to the number instead of opening the share sheet
- (web-ui-kit) make the profile avatar's empty state Figma's 1명 Profile
- (web/chat) flag pinned and muted rooms, and give the self room my photo
- (web/place) make the profile the last, mandatory step of creating a place
- (data/user) make the embedded $site write injectable, and pin apps/web to relay

### Bug Fixes

- (web/dialogs) correct safe-area insets in CreateChannelDialog
- (web/mypage) edit the account profile from a cloud, and settle the place before its profile
- (web/chat) give a group room its two-person placeholder on every surface
- (invite) send each batch recipient as its own E.164 entry
- (web/mypage) pin the account profile to relay, and block editing it from a cloud
- (data/place) carry id on place.update, and reconcile the list against the server

### Documentation

- (web/place) record the relay place scoping decisions and the avatar plan

### Refactor

- (web) move shared components out of home and stop barrels re-exporting heavy modules

### Other

- revert: (web/mypage) show the account profile of whichever session is active

## [2026-08-06] - root@0.49.0, @chatic/web@0.42.0

### Features

- (web/search) give place results their photo and the place placeholder
- (web/search) name the sender of a chat result, with their photo and date
- (web/search) say which cloud is being searched
- (web/search) show place, channel and chat results with their real context
- (data) read a search result's surrounding rows across clouds
- (web/search) switch the place, not just the cloud, when opening a result
- (web/channels) jump to a message by chatNo from search
- (web) add local global search page
- (app-runtime) wire global cache search into the cache storage strategies
- (data) add cross-cloud global cache search source

### Bug Fixes

- (web/search) load a chat author's profile instead of only reading cache
- (web/search) a chat sender is their place profile, not their account nick
- (web/search) name a chat result's sender the way the room does
- (web/channels) reach a jump target through the cache instead of paging for it
- (web/search) scope the scan to the active cloud, keep results on the way back
- (data) resolve MY read cursor, not a co-member's, for search unread counts
- (web/channels) stop the bottom pin from overwriting a message jump
- (web/search) stop the search effect re-running itself into a flicker loop
- (web/bridge) return to relay on relay-origin push taps instead of switching to '#'
- (web) handle a rejected global cache search instead of going silent

### Documentation

- (adr) add push relay/cloud crossover routing ADR and spec
- (adr) add local global search ADR and specs

### Refactor

- (search) drop the account-cache fallback for a chat sender

### Chores

- (web/search) log why a chat sender's profile went unresolved

## [2026-08-05] - root@0.48.3, @chatic/web@0.41.2

### Features

- (web/invite) adopt real cancel/reject and support international phone numbers

### Bug Fixes

- (web) reconcile with develop's cloud-promo work after the rebase
- (web/invite) hide the account-split banner once social is linked, and add the en key that leaked
- (web) stop the invite/verify screens overflowing narrow phones and hiding behind the keyboard
- (web/invite) a declined invite that was already accepted is not someone else's
- (web/invite) prove the invitee's number in the mode their session allows

## [2026-08-05] - root@0.48.2, @chatic/web@0.41.1

### Features

- (web/subscription) add login gate for subscription flows

### Bug Fixes

- (web) decode raw DOM Events in unhandledrejection reports instead of [object Event]
- (web/invite) gate useRelayInvites on relay verified, not the active slot
- (app-runtime/socket) name failing calls in socket errors, add reactive kind-verified state

## [2026-08-05] - No version updates

### Features

- (desktop-web/chat) bring back the sidebar message preview

### Bug Fixes

- (desktop-web/chat) keep a failed send out of the sidebar preview

## [2026-08-05] - root@0.48.1, @chatic/desktop-web@0.4.2

### Features

- (desktop-web/chat) fix the quick reactions to 👍 and 🆗
- (desktop-web/chat) react in one click, and let go of the toolbar afterwards
- (desktop-web/chat) mark an edited message, and clear a deleted one
- (desktop-web/chat) leave a tombstone wherever a message is deleted
- (desktop-web/chat) make editing and deleting a message legible
- (chat) react to messages with emoji
- (desktop-web/chat) edit and delete your own messages
- (desktop-web/settings) let this device turn off push notifications
- (desktop-web/chat) render join and leave events as notices
- (desktop-web/chat) round and shrink the person avatars
- (desktop-web/chat) quiet the channel sidebar
- (desktop-web/chat) compact the link preview into a chip

### Bug Fixes

- (desktop-web/chat) stop an unhandled rejection in invited-cloud recovery
- (desktop-web/chat) show reactions in the thread panel
- (desktop-web) rebuild the invited cloud's local record, name included
- (desktop-web) keep invited clouds on the rail across profiles
- (desktop-web) move the socket session when the place changes
- (desktop-web/chat) keep the message toolbar up while it has something open
- (desktop-web/chat) close the emoji picker once you have picked
- (data) mark a deleted chat hidden in the cache instead of dropping it
- (desktop-web/chat) say so when a reaction is rejected
- (desktop-web/chat) import the viewer-id helper MessageList calls
- (chat) make the reaction toggle optimistic, and roll it back on failure

### Documentation

- (web) correct the refresh-timing section against the code

### Refactor

- (desktop-web/chat) keep reactionKey internal
- (desktop-web) tidy the cloud rail merge and its recovery effect
- (desktop-web/chat) de-duplicate the reaction and identity rules
- (desktop-web/chat) drop the unfurl fields the chip never renders
- (desktop-web/chat) stop restating the avatar default

### Other

- test: (app-runtime) admit syncInvitedCloudName to the public surface
- test: (desktop-web/chat) render the two derivations that live in MessageList
- build: add a gate for identifiers that are used but never bound
- test: (desktop-web/chat) pin the reaction join, and toggle from the picker
- test: (desktop-web/chat) make the empty-unfurl case actually assert

## [2026-08-04] - root@0.48.0, @chatic/web@0.41.0

### Features

- (web-ui-kit) promote the plan comparison card and match the guide to Figma
- (web) rework relay home and cloud switcher, add the cloud guide screen
- (web-ui-kit) add PromoBanner and collapsible section header/footer slots

### Bug Fixes

- (web/home) stop the switcher shimmering forever and count only owned clouds
- (web/home) send the promo link to the cloud guide and stop the page scrolling sideways

### Documentation

- (web) record ADR-0034 and refresh the home/subscription feature docs

### Other

- test: (web/home) mock the relay-invite rows HomePage now reads
- test: (web/home) cover the relay-home branch and the switcher's section layout

## [2026-08-04] - root@0.47.0, @chatic/web@0.40.0, @chatic/landing@0.4.1

### Features

- (web/subscription) require a linked social account before charging
- (web/auth) prove an account through one packet, and read what is linked
- (web) ask for a place profile where a name should be
- (web/channels) one title chain per channel, one intro per stereo
- (web/mypage) hold the social-link section back until linking can be read
- (web/invite) show the invited place on a 1:1 accept screen
- (web/channels) name a 1:1 room the same way on every surface
- (web-ui-kit) match SystemMessage to the Figma chat-entry spec
- (web/mypage) keep the store row on iOS and branch its label
- (web/invite) open an invite on its own page instead of over home
- (web/invite) add the /invite/accept route
- (web/invite) add the redirect layer for the invite accept route
- (app-runtime) wait on a specific socket slot's handshake
- (web/invite) split the accept popup into group and 1:1 variants
- (web-ui-kit) add the invite accept screen's duotone glyphs
- (web/invite) resolve an accepted invite's room in three tiers
- (data) add remote-only invite and auth repositories
- (data) add the invite source and the auth identity packets
- (web/invite) gate relay invite issuance behind phone verification
- (web/invite) add relay 1:1 invite sender flow
- (web-ui-kit) add expired variant to StatusBadge
- (web/hooks) add local sent-invite log for relay invite tracking
- (web/bridge) add SMS composer bridge for relay invite delivery
- (web/invite) add the relay invite accept popup
- (web/invite) orchestrate the relay invite accept steps
- (web) wait for the DM room an accepted invite creates
- (web/invite) add the relay invite stubs and Track A contract mocks
- (web/auth) add the phone-verification screen for the relay invite flows
- (app-runtime) apply the verify-hash-alias session token to the relay socket
- (web-core) commit an already-issued relay token as the active session
- (web/mypage) add social-link section to account info (Track D)
- (web/home) detect the relay marker on invite deeplinks
- (web) add the relay invite and phone-verification contract hooks
- (data) wire the relay invite socket gateway

### Bug Fixes

- (data) drop unusable channel rows and honour an empty snapshot
- (web/channels) wait for a channel instead of calling a cache miss an absence
- (web/push) leave a way back when a push opens a room
- (web-ui-kit) hold the caret through a tapped send button
- (web/channels) let a member exist without a cached user row
- (web/auth) dock the phone-verify CTA on a floating panel
- (web-ui-kit) ride a bottom sheet above the soft keyboard
- (web/invite) retire the previous invite when reissuing
- (web/ui) scroll a focused field clear of the docked CTA
- (web/invite) restore the imports the contact-invite CTA switch needs
- (web) align channel list row avatars with Figma
- (web/invite) recognise a code-only share link as a relay invite
- (web/invite) stop a booting relay socket failing the accept as unclassified
- (web/appupdate) source the update row from the live check
- (web/invite) stop the countdown leaking ticks and wire the dropped invite fields
- (mobile/ios) build ReactNativeStaticServer in a space-free temp dir
- (web/invite) wire the rejected-state flag and drop the dead one
- (web/invite) refetch the invite list on window focus
- (web) restore develop's updateAvailable copy after the rebase merge
- (web-core) send logout straight home instead of rewinding history
- (app-runtime) reject when the relay socket keeps the old identity
- (web) align Track A·B relay invite screens with Figma
- (web/invite) make the cancel/reissue flags actually gate copy

### Documentation

- retire the manual test-flow notes
- (web) follow the place card reversal and the avatar glyph rename
- (adr) reverse the 1:1 place card exclusion and reset invite validity to 1 day
- (test-flows) add the 1:1 invite and DM chat manual flow
- (adr) record the DM name chain and the invite profile release
- (web/channels) rewrite the DM feature doc around the shared name chain
- (spec) mark the invite accept entry live
- (spec) plan the invite accept page split from home
- (adr) record the group and 1:1 invite accept variants
- (adr) record the three-tier resolution for an accepted invite's room
- (plans) record the roadmap audit and the three gaps it closed
- (adr) unify the data access surface on repositories
- (plans) hand the invite follow-up work to a fresh session
- (plans) record the invite track integration and what remains
- (web/invite) mark the relay invite accept spec live
- (web/invite) spec the relay 1:1 invite accept flow
- (web/auth) document the phone-verification architecture as Live
- (web/mypage) cite ADR-0033 request #6 in the social-link cache TODO
- (web/account) add social-links architecture doc for Track D
- (plans) base the invite tracks on the integration branch
- (adr) add relay DM invite ADR and parallel-track roadmap

### Refactor

- (app-runtime) stop handing the gateway bundle back out
- route every read and write through a repository
- (web) keep invite cancel and decline ids in the preference store
- (web-ui-kit) make the solid silhouette the only user avatar glyph
- (web/invite) stop asking for a place profile before accepting
- (web/invite) take the Dialog costume off the accept screen
- (web/invite) move the accept flow out of the home feature
- (web/channels) extract shared korean phone helpers
- (web/invite) swap the Track A mock for the real phone-verification screen
- (web/invite) split the invite dialog into a deeplink router
- (web/mypage) share Google/Apple provider icons between screens

### Chores

- (web/invite) drop an unused Button import
- (deps) bump chatic-sockets-lib to 0.4.9 and backend-api to 0.26.704

### Other

- test: (web/hooks) cover the phone-verification and social-attach hooks
- test: (app-runtime) pin device-id storage survival across the session switch

## [2026-07-30] - root@0.46.1, @chatic/desktop-web@0.4.1

### Features

- (desktop) tell the truth about the connection, and resend what failed
- (data) bound the desktop chat cache per channel
- (desktop) run the renderer sandboxed and add launch-at-login

### Bug Fixes

- (desktop) stop reporting the app language as English on every machine
- stop the desktop cache cap from applying to every browser client
- (desktop-web) show messages that are still sending or failed

### Documentation

- (readme) list the sandbox gate under Code Quality
- (adr-0006) correct the native-path claims after merging develop
- (adr-0006) record that full bounding did not take the planned migration

### Refactor

- (app-runtime) delete the outbox retry path no caller can enable
- dedup what the desktop work duplicated

### Chores

- keep wayfinder scratch maps out of the repo

### Other

- test: (desktop) fail the sandbox gate when it would test nothing
- test: (desktop) add a sandbox smoke gate that proves its own sensitivity
- style: (adr-0006) apply prettier to the amended section
- test: (desktop) name the file the mobile-parity assertion is copied from

## [2026-07-30] - root@0.46.0, @chatic/web@0.39.0

### Features

- (web-ui-kit) swap in the new DoU character/wordmark artwork
- (web/mypage) split the version row per Figma, gate update row to iOS
- (deeplink) add relay invite link support
- (web) add the app update prompt and wire it through appBridge
- (mobile) add versionService and wire the app-update bridge handler
- (app-messages) add CheckAppUpdate/OpenStore message contract

### Bug Fixes

- (mobile/ios) quote TARGET_TEMP_DIR in ReactNativeStaticServer's cmake build
- (mobile/sqlite) gate every query on migrations completing
- (core) improve database migrations and storage adapter robustness
- (web) silence no-empty-function for the test's foreground-handler stub
- (web/home) stop the DoU Home mascot clipping inside its avatar disc

### Documentation

- (adr) add app update check ADR

### Chores

- (web/home) drop the lastChat$ fallback from unread head calc
- (mobile) fix import order in affected version-check tests
- (mobile) bump app versions 0.21.1
- (web/appupdate) drop remaining kill-switch gating
- (web/appupdate) re-enable app update check feature
- (web) temporarily disable the app-update-check feature
- (mobile) bump app versions 0.21.0

## [2026-07-29] - root@0.45.0, @chatic/web@0.38.0

### Features

- (web/place) add the chat-room management screen
- (web/channels) show the invite-link copy action as text
- (web) add the Figma point blue and pink color tokens
- (web) float header and bottom chrome as translucent overlays
- (web) edit cloud name as the cloud entity and keep it fresh via cache
- (debug) show meta sync cursors in cache storage viewer

### Bug Fixes

- (web) stop the bottom-nav clearance collapsing on a bad safe-area inset
- (web) match the unread pill to the design system
- (web) keep the bottom sheet's rounded corners under the glass header
- (data) stop collapsing every place profile onto one cache key
- (web/home) float the create-dialog headers and re-enable place creation
- (web) keep bottom CTAs clear of the soft keyboard
- (web/home) stop forcing place-profile setup on place entry
- (web) make chrome insets, chat bubbles and profile sync behave under a keyboard
- (web) stop reserving keyboard height in the bottom safe-area spacer
- (app-runtime) migrate invited clouds from hot to cold on boot
- (web/channels) match MemberProfileDialog header top spacing to other modals
- (data) shorten meta sync-cursor TTL so stale channel lists re-sync
- (debug-mode) gate debug features solely by 10-tap unlock
- (app-runtime) use single-tier cache per platform (native cold-only, web hot-only)
- (web) gate device.sync sends on a connected socket
- (web/bridge) recover invited cloud on deep-link/push-tap before cloud switch
- (web) clear device viewing target when the app goes to background
- (web/home) make invite popup full-bleed so safe areas aren't white
- (web/channels) fall back self-chat title to profile nick when join nick is a raw id

### Refactor

- (web) keep the required-field asterisk out of ui-kit and desktop-web
- (web/place) split place settings into titled sections
- (web/place) open channel sort as a bottom sheet and restyle the place profile
- (web/home) route place-profile edit through the settings hub and trim the header menu

### Chores

- (web/mypage) open the account editor from the profile header
- (web/home) temporarily disable the CreatePlace dialog

### Other

- test: (web) repair the four suites that had rotted against their sources

## [2026-07-28] - No version updates

### Features

- (web/channels) add 1:1 DM chat screen

## [2026-07-28] - root@0.44.0, @chatic/desktop-web@0.4.0

### Features

- (mobile) custom web ZIP PoC — download, unzip, serve via local static server
- (desktop) default to the recolored desktop-web bundle
- (desktop) default to the desktop probe bundle, not the mobile one
- (desktop-web) drive the custom UI PoC from the debug panel
- (desktop) keep the custom UI across restarts, and fall back when it breaks
- (desktop) apply and reset a custom UI bundle from the tray
- (desktop) serve a custom UI bundle over a privileged local scheme

### Bug Fixes

- (mobile) silence partialize unused-binding warning
- (mobile) restrict SavePreference bridge writes to an allowlist
- (desktop) hand a bundle's client routes back to its router
- (desktop) make the custom-UI escape hatch reachable
- (desktop) bound the download, and stop claiming what the code does not do
- (desktop) refuse redirects, roll back a failed swap, serialize applies
- (desktop) close the symlink escape and stop apply from destroying a live bundle
- (desktop) fall back to the remote web when a custom bundle hangs
- (desktop) keep initWebUrl from seeding the custom-UI origin

### Refactor

- (mobile) simplify customZip per /simplify review
- (desktop) remove the duplicated state the custom UI PoC introduced
- (desktop) funnel web URL and origin trust through one module

### Chores

- (mobile) default custom-web-zip input to the S3 sample bundle

### Other

- build: reconcile the lockfile after landing the mobile PoC on current develop
- build: (mobile) wire native deps for custom web ZIP PoC

## [2026-07-28] - No version updates

### Features

- (web/place) add place settings hub with profile edit and channel sort

### Documentation

- (adr) add place settings hub ADR

## [2026-07-27] - No version updates

### Features

- (error-report) categorize and tag reports, attach breadcrumb context

### Bug Fixes

- (web/debug) keep scroll position stable when paging the log buffer

### Documentation

- (adr) add error-report categorization and enrichment ADR

## [2026-07-27] - No version updates

### Features

- (debug) add full CRUD + clipboard copy to cache DB browsers
- (app-runtime) activate native cold DB and make invited clouds recoverable

### Bug Fixes

- (mobile/deploy) anchor fastlane AAB and changelog paths to the fastlane dir
- (app-runtime) create invited cloud from push and sync its name via cloud.get

### Refactor

- (app-runtime) drop web-core invited-cloud registry; cache DB is single source

### Chores

- (mobile) bump app versions 0.20.1

### Other

- style: (debug) wrap StorageTestScreen editor panel line for prettier

## [2026-07-24] - No version updates

### Features

- (device-push) disable push mute in web; pin relay route to data layer

### Documentation

- (adr) update device push mute routing and web support decision

### Refactor

- (socket) implement per-slot runtimes to fix device linking
- (socket) pin device push mute to relay and enable per-slot sync runtimes

## [2026-07-23] - root@0.43.3, @chatic/web@0.37.3

### Features

- (web/mypage) add device global push-mute toggle
- (app-runtime/socket) add kind-scoped socket routing for relay-pinned device push

### Bug Fixes

- (admin-v2) drop removed useTokenRefresh from app bootstrap
- (web) align invite dialog and chat tests with updated backend model types

### Refactor

- (data) type device.update-remote response and reconcile push-mute from server echo

## [2026-07-23] - root@0.43.2, @chatic/web@0.37.2

### Features

- (web/home) make place-profile setup mandatory and harden absence detection
- (web/home) enhance cloud display and PRO tier logic
- (web/home) improve cloud switch sheet and restore guest entry
- (web/channels) unify channel-settings header title with the role-based rule
- (web/home) make header place-profile only, right avatar always clickable, cloud-name id fallback
- (web/channels) redesign the self chat room + role-based header title
- (web/channels) register chat-room join sync for the full member roster
- (web/home) branch channel-list title by role (owner=channel.name, member=join.nick)
- (web/channels) unify room-name placeholder to current room name / place profile
- (web/home) title self channel by join-list nick first, sort channel list by join updatedAt
- (web/home) show guidance on clouds with no active place
- (web/home) strengthen place-profile setup UX
- (app-runtime/sync) clean up removed join cache (implement JoinSyncPlan onRemove)
- (web-ui-kit) animate collapsible section expand/collapse height

### Bug Fixes

- (web/home) show place/channel lists on first cloud connect without a refresh
- (web/bridge) stop push navigation from piling up the history stack
- (web/channels) sort pending messages to the bottom of chat list
- (web) clean up safe-area handling for bottom CTAs and the top bar
- (testbed) apply role-based chat-room header title rule and fix broken div tags
- (web/home) fix stale last message in channel list (head-based refetch)
- (testbed) add a max width cap to chat message bubbles
- (web/channels) wrap long messages via min-w-0 on the message row
- (web-ui-kit) cap message bubble column at max-w-75% to prevent horizontal overflow
- (testbed) remove chat bubble horizontal overflow and wrap long messages
- (web/home) base unread count on the subscribed join list and fix bottom spacing
- (web/mypage) add bottom-nav spacing and fix the scroll container

### Refactor

- (web/sync) limit self-channel fetch to place-selected + relay-server
- (web/home) scope my-join sync to home (app badge observes only)
- (web/channels) remove chat-room join sync registration (global sync owned by home)
- (web/sync) drop the full channel snapshot, load notes-to-self via getSelfChannel

### Other

- test: (web/channels) align room-name dialog tests with the empty-field/placeholder contract

## [2026-07-21] - No version updates

### Features

- (web/channels) 나와의 채팅(self) 채널 유형 반영

## [2026-07-20] - No version updates

### Features

- (web/channels) 채팅방별 알림 끄기 (join.update notify 연동)

### Documentation

- (adr) 채팅방 알림 ADR 번호 0024→0025 리넘버
- (channels) 알림 토글 데이터 연동 기록 (ADR-0024) 및 설정 문서 갱신

### Refactor

- (web/channels) 알림 초기값을 channel.$join 대신 join 스트림에서 읽기

## [2026-07-20] - No version updates

### Features

- (web/channels) 그룹 채팅방 헤더 아바타 스택·총원·읽음표시 반영
- (web-ui-kit) 채팅방 헤더 meta 슬롯·읽음/안읽음 표시 확장

## [2026-07-20] - No version updates

### Features

- (web/channels) 채널 상세 팝업 Figma 재디자인 (방 정보 2모드·멤버 프로필·개인 방 이름)

### Documentation

- (adr) 채널 상세 다이얼로그 ADR 번호 0022→0023 리넘버
- (adr) 친구 설정 보류 사유·확정 디자인 기록(ADR-0022)
- (adr) 채널 상세 다이얼로그 재디자인 기록(ADR-0022) 및 channel-settings-ui 갱신

## [2026-07-20] - root@0.43.1, @chatic/web@0.37.1

### Features

- (web/channels) 초대 화면을 다이얼로그에서 페이지로 전환하고 Figma 디자인 반영
- (web-ui-kit) 초대 화면용 SelectedAvatarRow·InviteLinkCard·IconLink 추가

### Documentation

- 채널 초대 페이지 전환 기록(ADR-0022) 및 invite 피처 문서 추가

## [2026-07-20] - No version updates

### Features

- (web/channels) 채널 메인 화면 Figma 디자인 반영
- (web-ui-kit/chat) 채널 룸 화면 Figma 컴포넌트 추가/개선

### Documentation

- (adr) 채널 룸 Figma 개선 기록(ADR-0021) 및 chat-room-ui 갱신

## [2026-07-20] - No version updates

### Features

- (web/place-profile) 플레이스 프로필 수정 화면을 다이얼로그로 전환하고 생성/수정 공통화

## [2026-07-20] - No version updates

### Features

- (web/home) rebuild place & group-room creation screens on web-ui-kit

## [2026-07-20] - No version updates

### Features

- (web/channel-settings) 그룹방 설정 화면 섹션 리스트형 개편

### Documentation

- (channel-settings) 채널 설정 아키텍처 문서 및 ADR-0019 추가

## [2026-07-20] - No version updates

### Features

- (web/i18n) add localization for group chat invite target
- (web/invite-accept-screen) implement glassmorphism design
- (web-ui-kit/icons) add image icon
- (web/i18n) add UI localization for menus and place list Adds new localization keys to support various UI elements across the application. This includes:
- (web/channels) extend keyboard open tolerance in channel room Extends the `onPointerDown` handling to the entire bottom bar of the channel room. Previously, tapping on the padding or other elements within the message input's surrounding area could cause the mobile keyboard to dismiss.
- (web/channels) ensure message row avatar placeholder alignment
- (web/home) implement scroll restoration for home list
- (web/home) refine DoU Home avatar and standardize PlaceAvatar Further refines the 'DoU Home' place avatar to precisely match Figma specifications (2869:48261). The mascot is now displayed on a 42px brand-green disc with a hairline border.
- (web-ui-kit/message-input) keep mobile keyboard open
- (web-ui-kit/place-avatar) render name initial or home glyph
- (web/home) brand default place as DoU Home and refine avatars

### Bug Fixes

- (web/home) gate profile prompt on settled app context
- (web/runtime) gate foreground sync on user verification

## [2026-07-16] - No version updates

### Features

- (web/issue-report) add floating issue report widget
- (web-core) attach logs & device context to reportIssue

### Documentation

- (issue-report) add feature doc + ADR-0017

## [2026-07-16] - No version updates

### Features

- (web/home) redesign invite accept popup on web-ui-kit
- (web-ui-kit) add AlertDialog single-action variant and Clock/Users icons

### Documentation

- (home) add invite-accept architecture doc + ADR-0016

## [2026-07-16] - No version updates

### Features

- (web/channels) redesign channel settings with profile & notification dialogs
- (data/channels) support owner kick via leaveChannel userId

### Documentation

- (channels) add channel-settings-ui doc + ADR-0015

## [2026-07-16] - No version updates

### Features

- (web/home) apply ADR-0014 Figma visual refinement
- (web-ui-kit) add ImageAvatar and drop FloatingTabBar gradient backdrop

### Documentation

- (home) add ADR-0014 and sync home feature doc

## [2026-07-15] - No version updates

### Features

- (web/layout) floating bottom nav in shell + redesign MyPage on web-ui-kit

### Documentation

- (adr) renumber layout-shell ADR 0010 → 0011

## [2026-07-15] - root@0.43.0, @chatic/web@0.37.0

### Features

- (web) add place profile create overlay
- (web-ui-kit) add TextField enforceMaxLength for soft over-limit

### Bug Fixes

- (web-ui-kit) stop AlertDialog action row inheriting buttonVariants

### Documentation

- (adr) renumber place-profile ADR to 0012 under docs/adr

## [2026-07-15] - No version updates

### Features

- (web/channels) rebuild chat room screen on web-ui-kit
- (web-ui-kit) add chat AvatarGroup/ReadReceipt/SystemNotice + header/row/input slots

### Documentation

- (channels) add chat-room-ui architecture doc + ADR-0010

## [2026-07-15] - No version updates

### Features

- (web-ui-kit) add CollapsibleSection and UnreadBadge pill variant

### Documentation

- (adr) renumber home web-ui-kit migration ADR to 0013

### Refactor

- (web/home) migrate home screen to web-ui-kit (ADR-0010)

## [2026-07-15] - root@0.42.4, @chatic/web@0.36.1, @chatic/desktop-web@0.3.5

### Features

- (app-runtime) cid-scoped sync + restore SDK auth-gated sync (Phase 2f)
- (app-runtime) dual-socket logout + same-wss cloud switch re-auth (Phase 2e)
- (app-runtime) activate dual sockets (relay + cloud) end-to-end (Phase 2d)
- (app-runtime) dualize SocketManager to Map<kind> with an active facade (Phase 2c)
- (web-core) add per-server (kind-explicit) auth bridge helpers (Phase 2a)
- (app-runtime) delegate logout to ClientSocketAuth + HTTP fallback (Phase 1c)
- (app-runtime) delegate login re-auth and site switch to ClientSocketAuth (Phase 1a/1b)
- (app-runtime) adopt SDK AuthController for single-socket auth (Phase 0)

### Bug Fixes

- (web/app-runtime) prevent duplicate channel sync on cloud switch (raine-client-socket-auth)
- (app-runtime/socket) gate auth.update on device.save:ok
- (web) fetch the new site's channels on a site switch (Trigger 4)
- (app-runtime) lower SDK auth refresh fallback to 5min (no-expiresIn stopgap)
- (app-runtime) reauth registers unconditionally + targets the kind's client (review #4/#6)
- (web-core) make logout a local-only teardown (drop POST /users/logout)
- (web-core) skip boot HTTP relay refresh in apps/web (SDK owns refresh)
- (app-runtime) gate socket re-auth on a verified connection (Phase 2 runtime fix)
- (app-runtime) clean up react-hooks/exhaustive-deps directives (Phase 2g)
- (app-runtime) address adversarial review of the SDK-auth migration (6 findings)

### Documentation

- (app-runtime) rewrite signing.md for per-socket kind routing (Phase 2g)
- (auth) mark web-core parallel refresh as deprecated in the SDK path (Phase 2)
- (auth) correct multi-socket + ClientSocketAuth design against SDK 0.4.5

### Refactor

- (app-runtime/socket-auth) align socket authId and identity token usage
- (app-runtime) consolidate runtime-layer hooks + rewrite/realign docs
- (app-runtime/socket-auth) adjust test mock access
- (desktop-web/runtime) remove external socket delegate injection
- (desktop-web/socket-recovery) align wake recovery with SDK reconnect
- (app-runtime/connection) adjust test import for RuntimeConnectionHost
- (web) consume relocated session hooks from app-runtime
- (app-runtime) split socket/auth, relocate session hooks, tighten surface
- (web-core) extract config module and group the public barrel
- (app-runtime/connection) single init driver + relay logout is manual-only
- remove dead code + collapse redundant refresh flag (code-review cleanup)
- (web-core) remove redundant CLOUD_IS_ACTIVE_KEY

### Other

- perf: (web-core) per-cloud token cache + align home place cid to optimistic
- perf: (web) parallelize independent socket fetches in background sync

## [2026-07-14] - No version updates

### Bug Fixes

- (cloud) derive cid from payload instead of active-server context
- (auth) skip local cache clearing on logout

## [2026-07-12] - No version updates

### Features

- (logging) capture full network detail in transport logs

### Bug Fixes

- (invite) resolve invite-accept errors to specific messages
- (debug) use correct device and install IDs

### Refactor

- (invite) inline resolveInviteErrorKey into useInviteAccept

## [2026-07-10] - root@0.42.3, @chatic/desktop-web@0.3.4

### Bug Fixes

- (desktop-web) sort pending sends to the bottom, not the top
- (desktop-web) show last main-channel message in channel list preview

### Refactor

- (desktop-web) dedupe chat sort, memoize channel preview

## [2026-07-09] - root@0.42.2, @chatic/desktop-web@0.3.3

### Bug Fixes

- (desktop-web) drop cache reads that resolve after unsubscribe
- (desktop-web) re-subscribe cache observers on uid change

## [2026-07-09] - root@0.42.1, @chatic/desktop-web@0.3.2

### Bug Fixes

- (desktop-web) scope the Home channel list by the real site id

## [2026-07-09] - root@0.42.0, @chatic/web@0.36.0, @chatic/admin@0.4.2

### Features

- (web/debug) rework web log viewer with filter, search, and detail
- (mobile/perf) implement boot metrics and debug mode sync Introduce `BootMetricsService` to track native boot milestones and integrate web-side boot metrics via the `SendBootMetrics` contract. This also implements web-native debug mode synchronization through the `SetDebugMode` contract, enabling a single 10-tap unlock for both layers.
- (web/native) sync debug mode and report boot metrics
- (app-messages) add web-native boot perf and debug mode contracts
- (logger) add pub/sub logging core with in-memory web buffer
- (web/debug) add boot/perf instrumentation to the debug overlay
- (web) manage theme via usePreferenceStore with system default

### Bug Fixes

- (web/home) re-subscribe cache observers on uid change
- (web/debug) load native log buffer via bridge response, not events

### Documentation

- (mobile/docs) add v0.19.2 baseline boot metrics and analysis
- (web) document theme architecture and refresh stores doc

### Refactor

- (admin) disable admin module and simplify app structure
- (web/debug) consolidate debug tools into a single overlay

### Chores

- (mobile) bump app versions 0.19.2

## [2026-07-09] - root@0.41.1, @chatic/desktop-web@0.3.1

### Bug Fixes

- (desktop-web) show the default cloud's self channel

## [2026-07-08] - No version updates

### Features

- (mobile-deploy) document mobile app deployment pipeline
- (mobile-release) implement Fastlane configuration for deployment
- (mobile-release) add mobile app deployment and versioning scripts

### Bug Fixes

- (web/bridge/navigation) compare full location for push navigation

### Chores

- (mobile) bump version to 0.19.1

## [2026-07-08] - root@0.41.0, @chatic/desktop-web@0.3.0

### Features

- (desktop-web) restore the last-open channel when returning to a cloud
- (desktop-web) lock the cloud rail until a switch settles, not just the exchange
- (desktop-web) hold each cloud's channel list through switch blips with a snapshot
- (desktop-web) keep each cloud's channel list on switch — no flicker

### Bug Fixes

- (data) don't prune the channel list on an empty refresh response
- (app-runtime) scope channel cache writes to the socket's actual cloud
- (app-runtime) reject socket frames from a cloud the cache no longer points at
- (desktop-web) hold the channel skeleton across a cloud switch until it re-verifies
- (app-runtime) drop socket cache writes during a cloud switch to stop partition poisoning
- (desktop-web) only fold REAL, non-active clouds into the dock badge
- (desktop-web) re-key the channel list on cloud switch, not just place
- (desktop-web) stop the dock badge sticking at 1 with everything read

### Chores

- (desktop-web) remove channel-switch and badge diagnostic logs
- (desktop-web) use console.log for channel diagnostics so they show on desktop
- (desktop-web) add diagnostic logs to pinpoint the channel-switch flicker

### Other

- revert: (desktop-web) roll back the channel-switch changes to baseline

## [2026-07-08] - No version updates

### Features

- (device) sync foreground/background presence status via device.sync
- (notifications) show in-app message for foreground pushes
- (navigation) normalize history stack for push links
- (chat) hide own system messages from chat list and preview

### Bug Fixes

- (web/push-nav) send WebAppReady handshake after arming cold-start capture
- (bridges) ignore log relay traffic for web-ready detection
- (sync) allow foreground sync when unverified

### Documentation

- (push) document in-app banner implementation in push scenarios

### Refactor

- (device-sync) rename notifyViewing to syncDevice

### Chores

- (mobile) bump app versions 0.19.0
- (ios) apply Xcode project normalization
- (mobile/deeplink) warn when a push tap resolves to no path

### Other

- test: (bridges) drop duplicated relay-readiness spec
- test: (bridges) validate ignoring log/console relays for web-ready
- build: (deps) update @lemoncloud/chatic-sockets-lib to 0.4.6

## [2026-07-07] - No version updates

### Features

- (push) resolve device identity from single source with composite split
- (push) register web devices with bare unique device id

### Other

- build: (mobile) bump mobile app version to 0.18.0

## [2026-07-07] - No version updates

### Features

- (web/sync) refresh chat feed and lists on app foreground return
- (app/sync) full channel snapshot on rising edge + 1-day sync cursor TTL

### Documentation

- (web/data-flow) document foreground-return refresh trigger
- (web/data-flow) document channel snapshot on rising edge and sync cursor TTL

## [2026-07-07] - root@0.40.0, @chatic/desktop-web@0.2.0

### Features

- (desktop-web) reconnect the live socket on wake/refocus/online
- (desktop-web) scroll to latest on notification open; drop cross-cloud sender name
- (desktop-web) foreground toast click opens the channel too
- (desktop-web) cross-cloud push click navigation, mention-mode + dock badge
- (desktop-web) migrate app layer to v2 engine (socket + cache/sync)
- (desktop-web) reset account-scoped stores and caches on logout
- (desktop-web) dev-only account switcher in debug panel
- (desktop-web) global DND/snooze/quiet-hours + device-local mentions inbox

### Bug Fixes

- (web-core) recover the cloud session on a wake-expired refresh instead of wedging
- (desktop-web) stop the channel skeleton spinning forever on a wake-wedged socket
- (desktop-web) await socket handshake before push-open cloud/place switch
- (desktop-web) restore self profile display — read facts from useSessionProfile
- (desktop-web) show channel, sender and message in every notification
- (desktop-web) show channel-list skeleton instead of a false "No channels yet"
- (desktop) parse the nested push payload — server moved chat fields into data.payload
- (desktop-web) cross-cloud push + badge — resolve source cloud by channel, not uid
- (desktop-web) restore cross-cloud badge — learn cloud uid without a selected site
- (desktop-web) unstick the open channel's feed; drop the duplicate same-cloud banner
- (desktop) review fixes — dead bridge posts, window-lifetime guards, recovery backoff
- (data) map the join read cursor from the server's chatNo field
- (desktop) permission gating, renderer crash recovery, timer hygiene, error-page locale
- (desktop) inject real stage/version into the renderer, register push with stage
- (app-runtime) stop treating failed socket auth as verified
- (desktop) notification fixes — FCM click routing, silent-push banner, DND gate, focused doubles
- (app-runtime) self-heal a socket left disconnected so sends aren't lost
- (desktop-web) cross-cloud badge id-space + phantom place badge
- (desktop-web) update unread badges on push, attribute cross-cloud by uid map
- (desktop-web) resolve cross-cloud push to its cloud by source-cloud uid
- (desktop-web) harden v2 desktop — switching, unread badge, notifications, boot crashes
- (desktop) auto-recover from network-down load failures on boot/wake
- (desktop-web) restore last-selected place and channel on refresh
- (desktop-web) make @-mention autocomplete work with Korean IME
- (desktop-web) auto-load older history when the feed underfills the viewport
- (desktop-web) select @-mention on Enter, not send
- (desktop-web) open thread panel when jumping to a thread-reply mention/saved item
- (desktop-web) auto-reload renderer when socket wedged after sleep/wake
- (desktop-web) send bridge requests in object form, not positional
- (desktop-web) clear the unread divider on refocus, in step with the badge
- (desktop-web) deliver same-cloud OS notifications for live messages
- (desktop) refresh FCM token on launch + periodically to keep push alive
- (profiles) stop global nick clobbering place profile on member fetch

### Documentation

- (desktop-web) tidy the cross-cloud push presenter comment
- (audit) postmortem on channel-specific push broadcast gap

### Refactor

- (desktop) renderer owns cross-cloud banner decision; dedupe auth-state check
- (desktop-web) harden @-mention typeahead from code review

### Chores

- (docs) drop docs from this PR
- (desktop-web) temp diagnostic log for mention-capture gate
- (desktop) bump version to 0.0.13
- (desktop) drop per-channel banner coalescing

### Other

- perf: (desktop-web) restore MessageRow memoization, unserialize sends
- test: (desktop-web) cover socket wedge-reload self-heal logic

## [2026-07-07] - No version updates

### Features

- (app-runtime/push) shared device-token registration with force re-register

## [2026-07-06] - No version updates

### Features

- (mobile/push-ios) capture iOS notification taps
- (web/push-nav) await socket handshake before cloud/site switch
- (badge) background push increment + foreground reconcile
- (web/debug) add Push (token & receive) debug page and device info
- (mobile/debug) tap notification test log rows to copy
- (mobile/webview) compose uniqueId from device + Firebase install id
- (mobile/push) route notification taps to WebView via OnNavigate with cid/sid
- (scripts) enhance test push script with payload options

### Bug Fixes

- (ios/push) accept loc-args as native array or JSON string in NSE
- (mobile/deeplink) build invite query as string to keep params on device

### Documentation

- (mobile/docs) translate mobile app documentation to Korean

### Refactor

- (mobile/push-deeplink) converge inbound navigation on DeeplinkService + OnNavigate

### Chores

- (mobile/webview) reorder import in FirebaseInstallId test

### Other

- build: (mobile) bump mobile app version to 0.17.0

## [2026-07-03] - root@0.39.0, @chatic/web@0.35.0

### Features

- (web-core/api) introduce user and cloud profile API calls
- (last-chat) introduce useLastChat hook for message preview
- (app-runtime/socket) introduce gateSyncOnAuth option
- (home/unread) introduce unread dots and global app badge
- (testbed/unread) introduce cloud unread snapshots and dots
- (bridge/navigation) handle native push navigation (raine-auth)
- (testbed/manage) introduce place and channel management
- (app/profile) introduce profile update hooks and migrate app
- (app/runtime) add MyUserSeedRunner to prevent profile flashes
- (app/hooks) introduce app-level user profile and permissions
- (app-runtime) introduce useSessionProfile hook
- (testbed) implement unread counts and profile management
- (home) improve profile display and unread count accuracy
- (i18n) add system message and profile setup translations
- (testbed) add system message sending and display
- add invite link converter debug tool
- add system message suffix key mapping
- refresh user profile in background sync
- add profile to remote user gateway factory
- implement getMyProfile and cache site data
- add profile to UserDomainGateway and MockRemoteGateways
- add getMyProfile to UserRemoteDataSource
- re-export chat enums from socials-api Re-exports `ChatStereo` and `ChatSubType` from the `@lemoncloud/chatic-socials-api` package. This allows applications to reference these enum values through the data layer, rather than directly importing from the upstream socials-api package. The fields are already inherited by `DomainChat` and `DomainChannel`.

### Documentation

- (app-runtime/sync) update screen registration map for last chat & unread
- (auth) document SDK AuthController impl. and multi-socket design
- (notifications) document push notification and deep link navigation
- (auth) document SDK AuthController adoption and architecture
- (channels) document system messages (join/leave)

### Refactor

- (session) clarify delegatorId lifecycle and management
- (api/telemetry) streamline identity reporting
- (auth) streamline token refresh and session init
- (session) streamline identity state and profile management
- (testbed) remove deprecated identity fields from RuntimeOverlay
- (users) remove deprecated cloud update functions
- (web-core) streamline auth and identity data access
- (web-core) remove deprecated user hooks

### Chores

- update dependencies

## [2026-06-30] - root@0.38.0, @chatic/web@0.34.0

### Features

- implement route-based device viewing sync
- add DeviceRepositoryV2 for device viewing sync Introduces `DeviceRepositoryV2` to manage device viewing synchronization. This repository forwards viewing type and ID to the remote data source, allowing the server to track which target a device is currently viewing.

### Bug Fixes

- set active to true for setMyProfile

### Documentation

- add screen-registration-map.md for sync registration

### Refactor

- simplify channel member hydration
- update import paths for RuntimeBinding and SocketSessionDelegate This commit updates the import paths for `RuntimeBinding` and `SocketSessionDelegate`. Previously, these types were imported from `../runtime/useRuntimeBinding` and `../socket/types` respectively. They have now been moved to `../runtime` and `../socket`.
- remove useMyJoinsSync hook and related logic
- refactor chat sync plan
- remove console log from sync plans

### Chores

- (deps) update chatic-sockets-lib to 0.4.2

## [2026-06-29] - root@0.37.0, @chatic/web@0.33.0

### Features

- update dependencies for sockets and model
- update mobile app to handle invite links at root
- (channels) refactor channel management and routing
- (testbed) refactor docs structure and add invite flow
- (data) remove legacy v1 data sources and repositories
- (app-runtime) refactor socket and sync layers for v2
- (app-runtime) refactor sync and socket layers for v2
- refactor socket and sync layers for v2 (main)
- (app-runtime) refactor socket and sync layers for v2
- (data) refactor remote data sources and repositories
- (testbed) implement testbed application structure and routing
- (app-runtime) implement core runtime and session management
- (web-core) add auth and user hooks, refactor session layer

### Bug Fixes

- normalize profile IDs and improve sync handling

### Documentation

- update README for @chatic/data module
- add API infrastructure specification
- (web-core) migrate socket dependencies to app-runtime and data
- (data) restructure libs/data docs to match current architecture
- remove outdated documentation files

### Refactor

- remove unused event bus and repository types
- simplify localFactory for V2 data migration
- streamline web-core and remove unused code
- refactor web-core-module
- add 'meta' cache type and update views
- remove unused chat API and hooks The `libs/chats` library, including its API endpoints and React hooks, is no longer in use and has been removed. This cleans up the codebase by eliminating dead code.
- consolidate API and hook exports

## [2026-06-17] - root@0.36.0, @chatic/desktop-web@0.1.0

### Features

- (desktop-web) dock debug tools as a resizable side panel

### Bug Fixes

- (desktop) build dev installer via extends config (electron-builder 25.1.8)
- (ci) bump versions from merged commits, not just squash messages
- (desktop-web) resolve own place profile from cache by account uid
- (ci) preserve generic provider when overriding desktop publish url

### Chores

- (desktop) add desktop:start:local to load the local web server

### Other

- build: add app-messages lib reference

## [2026-05-12] - root@0.35.2, @chatic/web@0.32.2

### Refactor

- relocate web-specific types

## [2026-03-20] - root@0.35.1, @chatic/web@0.32.1

### Features

- (users) add fetchClouds API and useClouds hook

### Bug Fixes

- guard against undefined cloud.id in onSelectCloud

### Refactor

- replace usePlaces with useClouds from @chatic/users

### Chores

- comment out AddAccountButton temporarily
- (deps) bump @lemoncloud/chatic-backend-api to 0.26.316
- update iOS project files and web tsconfig references

### Other

- style: add bottom padding to CloudSessionSheet

## [2026-03-19] - root@0.35.0, @chatic/web@0.32.0

### Features

- add place info edit page with useUpdateMyPlace hook
- add social login (Google/Apple OAuth) on mobile app webview
- clear usertoken cache and OAuth session on logout
- improve PlaceList/ChannelList visibility based on cloud/place selection
- add resizeImage util and useUpdateMyProfile hook
- update ProfileEditPage with image resize and useUpdateMyProfile
- update PlaceInfoPage - name edit only, remove thumbnail upload
- show global loader while socket is connecting

### Bug Fixes

- allow isInvited users to view places without selectedCloudId

### Chores

- add libs/users tsconfig ref, bump chatic-sockets-api to 0.26.126

## [2026-03-18] - root@0.34.0, @chatic/web@0.31.0, @chatic/landing@0.4.0

### Features

- add child policy page

### Chores

- update AndroidManifest.xml
- bump version 0.8.2

## [2026-03-18] - root@0.33.1, @chatic/web@0.30.1, @chatic/admin@0.4.1

### Chores

- rename Chatic to DoU in workflows and UI

## [2026-03-18] - root@0.33.0, @chatic/web@0.30.0

### Features

- register device token after authentication
- add debug logs for device token registration
- add registerDeviceToken api and useRegisterDeviceToken hook

### Bug Fixes

- hardcode application name to chatic for device token registration

### Chores

- update dependencies

## [2026-03-18] - No version updates

### Chores

- (deps) update page transition package and import

## [2026-03-17] - root@0.32.0, @chatic/web@0.29.0

### Features

- add zustand storage adapter
- update theme store

### Bug Fixes

- resolve keyboard area padding issue

### Refactor

- refactor App
- update code convention

### Chores

- add comment to useQueryString hook

### Other

- style: apply safe-area

## [2026-03-17] - root@0.31.0, @chatic/web@0.28.0

### Features

- migrate @lemoncloud/react-page-transition

## [2026-03-17] - root@0.30.0, @chatic/web@0.27.0

### Features

- move PlaceList header inside component with filter dropdown
- place management page improvements
- add total unread badge to BottomNavigation
- reset selectedPlaceId on invite login & switch deeplink to local

## [2026-03-16] - root@0.29.0, @chatic/web@0.26.0

### Features

- add SplashScreen

### Bug Fixes

- fix build error

### Refactor

- change keyboard padding strategy (delegate from Native to Web)

### Chores

- add dependencies lottie-react-native
- add splash lottie file
- add import
- bump mobile version 0.8.0
- update package.json

## [2026-03-16] - root@0.28.0, @chatic/web@0.25.0

### Features

- add profile dropdown and improve message handling
- (chats) add notification settings page
- add report and block member functionality

### Refactor

- update webview url configuration
- (chats) simplify invite friends dialog and notification settings
- (mypage) remove MyPage route
- (device) improve contact permission handling

### Chores

- update page layout classes
- update ContactListItem component styling
- replace user image with icon

### Other

- build: (theme) update tsconfig lib references

## [2026-03-16] - root@0.27.0, @chatic/web@0.24.0

### Features

- update version update banner component
- add update checker and remove unused code
- add OpenURL message
- add phone number validation for Korean format
- (places) add delete and leave place dialogs
- (theme) add theme management
- add onboarding steps with i18n support

### Refactor

- (ui) introduce PageHeader component
- (main) update webview url and page layout

## [2026-03-16] - root@0.26.1, @chatic/web@0.23.1

### Bug Fixes

- fix native chat message load not working
- improve read status handling and unread count refresh
- update ReadStatus and HomePage display
- improve display name and logout handling for invited users
- show ReadStatus on all messages, hide when memberNo <= 1

## [2026-03-16] - root@0.26.0, @chatic/web@0.23.0

### Features

- add page transition
- add Android-specific view transitions
- add alert to exit

### Bug Fixes

- improve back button handling
- add debug logging and update canGoBack logic

### Refactor

- (chats, places) remove pt-safe-top class
- use LoadingFallback for loading states
- implement page-transition lib
- improve dialog handling
- (navigation) simplify back button handling
- remove console logs

## [2026-03-16] - root@0.25.1, @chatic/web@0.22.1

### Bug Fixes

- fix error for ios share sheet case

### Documentation

- update app-messages README.md

### Refactor

- append invite link to message field

## [2026-03-16] - root@0.25.0, @chatic/web@0.22.0

### Features

- (mypage) add view onboarding again feature
- add limit exceeded dialog and place creation limit

### Chores

- (ui) replace emojis with icons in ChannelList

## [2026-03-16] - root@0.24.0, @chatic/web@0.21.0

### Features

- (web) move auth routes to commonRoutes for auth-independent access
- (auth) redirect to / after login, /auth/login after logout, fix isInvited storage
- (web) apply isCloudUser logic using isInvited flag across components

### Refactor

- (web-core) remove dynamic endpoint override from static constants
- (mobile) restore webviewUrl to Config, remove dev localhost override

## [2026-03-16] - root@0.23.1, @chatic/web@0.20.1

### Refactor

- update message detail header layout

## [2026-03-16] - root@0.23.0, @chatic/web@0.20.0

### Features

- (web) migrate dialogs to Radix UI with back button prevention support

### Bug Fixes

- improve android back button handling

### Refactor

- (ui) replace X icon with ChevronLeft in multiple pages
- (ui) unify page headers
- (ui) update search input and add can go back functionality

### Chores

- add pt-safe-top to multiple page components
- (ui) adjust page layouts and header styling

## [2026-03-15] - root@0.22.0, @chatic/web@0.19.0

### Features

- hide invite UI and fix memberNo zero display for guest users
- add 500ms delay before fetching channel list

## [2026-03-14] - root@0.21.0, @chatic/web@0.18.0

### Features

- add global loader with message for cloud/place switching
- add saveSelectedCloudId/saveSelectedSiteId, getSocketSend, refreshToken target param
- skip selectedPlaceId check for guest users in channel bootstrap
- place session and cloud session sheet updates

### Bug Fixes

- fix make-site response payload type to use site$ field
- fix type error for $user access in useDynamicProfile

### Refactor

- (places) add useClouds hook, replace usePlaces in useCloudSession

## [2026-03-13] - root@0.20.0, @chatic/web@0.17.0

### Features

- update search and implement places
- update UI
- implement back button handling for hybrid app
- (places) add place order feature
- (places) add SortablePlaceItem component

### Refactor

- (home) enhance CreatePlaceDialog validation

## [2026-03-13] - root@0.19.0, @chatic/web@0.16.0

### Features

- place 관리, 검색, UI 개선
- (place) add place list, create place, cloud session sheet
- (cloud) expose clouds/isCloudsError from useCloudSession, apply to CloudSessionSheet
- (home) show no-cloud error state when isCloudsError
- (i18n) add cloudSessionSheet and homePage cloud error keys
- (search) implement real-time search with useMyPlaces and useMyChannels

### Bug Fixes

- (chat) fix textarea overflow by using items-end and rounded-3xl
- (onboarding) persist onboarding completed state to localStorage
- (mobile) restore Config-based webview URL
- (auth) preserve profile $user on cloud select, wait for profile before render

### Other

- style: (ui) apply dark monochrome theme to BottomNavigation, remove workspace settings from MyPage

## [2026-03-13] - No version updates

### Features

- (profile) add local profile overrides and image upload

## [2026-03-13] - root@0.18.0, @chatic/web@0.15.0

### Features

- update mypage
- (mypage) move settings from AccountInfoPage to MyPage
- update version info and device info

### Refactor

- rename onboarding images
- (mypage) update layout and styling for mypage features
- (mypage) replace AlertDialog with custom dialog implementation

## [2026-03-13] - No version updates

### Features

- (auth) add invite acceptance feature
- (chats) implement invite friends functionality
- (chats) add deeplink to invite friends share message

### Refactor

- (auth) update login and env storage logic

## [2026-03-13] - root@0.17.0, @chatic/web@0.14.0, @chatic/admin@0.4.0

### Features

- update home UI
- (home) remove channel description and sort channels by latest activity
- (chats) add empty state and invite friends feature
- implement search page
- update search
- improve invitation logic
- update room settings
- (chats) add unknown user label and improve member list item

### Bug Fixes

- (home) enhance CreateChannelDialog validation

### Refactor

- (search) parallelize message loading
- improve invite login failure handling and dialog components

### Chores

- (chats) update color scheme and typography

## [2026-03-13] - root@0.16.0, @chatic/web@0.13.0

### Features

- (mypage) add workspace settings and language select
- add i18n to web pages
- add chats indexedDB and update i18n

### Refactor

- (ui) update webview url and dialog variant

### Chores

- update branding to DoU

## [2026-03-12] - No version updates

### Features

- (place) show global loader while selecting place
- (channels) set isLoading true when requesting chat/mine

### Bug Fixes

- (auth) fix cloud token refresh not triggering on reconnect
- (socket) reset isVerified on disconnect
- (place) skip auto select if place session already exists

## [2026-03-12] - root@0.15.0, @chatic/web@0.12.0

### Features

- (web-core) add cloudCore, calcSignature util, useDynamicProfile hook
- (auth) add refreshCloudToken API and useRefreshCloudToken hook
- (socket) replace useSocketAuth with useCloudTokenRefresh for token refresh
- (users) add issueCloudDelegationToken API
- (home) add usePlaceSession hook and getPlaceSession util
- remove simplecore

### Bug Fixes

- add stereo=place query param to usePlaces
- (home) expand PlaceList name width, add isGuest selection style
- (ui) increase input height/padding, fix safe-top default to 0px

### Refactor

- migrate auth and data fetching to webCore
- (layout) move BottomNavigation from MainLayout to HomePage and MyPage
- (mypage) rename LoginFormPage to LoginPage, split MyPageLoginRoutes
- (profile) unify profile.uid usage via useDynamicProfile across features

### Chores

- add @types/crypto-js dependency
- (mobile) temporarily hardcode webview url to localhost:5004
- (assets) add figma reference images

## [2026-03-12] - root@0.14.0, @chatic/web@0.11.0

### Features

- add my page feature with language settings
- add internationalization support

## [2026-03-12] - root@0.13.1, @chatic/web@0.10.1, @chatic/admin@0.3.1

### Refactor

- (deeplinks) use inviteCode instead of userId
- update invite link creation to use invite code as document ID
- (deeplinks) change deeplink identifier from userId to inviteCode

## [2026-03-11] - root@0.13.0, @chatic/web@0.10.0

### Features

- skip places fetch for guest users
- add internal login flow
- add AWS SigV4 request signing
- restrict channel creation for guest users
- add BottomNavigation component
- handle guest/user profile view in MyPage
- add friend UI integration (AddFriendSheet)

### Bug Fixes

- prevent duplicate mine requests in useMyChannels
- handle useLogin onComplete callback

### Refactor

- improve simpleWebCore session management

### Chores

- add image assets
- update Podfile.lock and yarn.lock

### Other

- style: update page layouts

## [2026-03-10] - root@0.12.2, @chatic/web@0.9.1

### Refactor

- simplify modal logic and styling

## [2026-03-10] - root@0.12.1, @chatic/landing@0.3.1

### Chores

- update icons and images

## [2026-03-10] - root@0.12.0, @chatic/web@0.9.0

### Features

- update app/web message
- extend LogTag
- implement permission service
- implement device control service
- add useDeviceHandler hooks
- implement web/app message about permission
- implement usePermissionHandler
- add DeviceTestScreen
- update AppWebView
- add new bridge messages to MainScreen
- update webview component
- update bridge method
- implement BridgeTestScreen

### Refactor

- replace export path
- update messageStore
- add case that picker canceled in openDocument func

### Chores

- add dependencies
- add device permissions
- revise app/web message type field
- bump version 0.5.0

## [2026-03-10] - root@0.11.0, @chatic/landing@0.3.0

### Features

- update logo
- (landing) add Open Graph and Twitter Card metadata

### Refactor

- (deeplink) simplify desktop UI

## [2026-03-09] - root@0.10.0, @chatic/web@0.8.0

### Features

- support dynamic WebSocket endpoint via localStorage and RN bridge
- add places lib with api, hooks, and types
- add registerDevice api and hook to auth lib
- add useDynamicDeviceId hook to resolve deviceId by environment
- integrate PlaceList with usePlaces in HomePage
- add isGuest computed state to useSimpleWebCore

### Bug Fixes

- use function call instead of value reference in inviteLink
- inject safe area CSS variables via injectJavaScript on insets change
- set profile from server response after login
- update fetchPlaces endpoint

### Refactor

- replace LoginPage with auto login, move token login to TokenTestLoginPage

### Other

- style: update styles
- revert: restore webviewUrl to original value

## [2026-03-09] - root@0.9.0, @chatic/admin@0.3.0, @chatic/landing@0.2.0

### Features

- update light theme to landing
- update landing page for deeplink
- initialize env from URL query params

### Refactor

- remove debug logs
- handle deferred deeplink test data
- update displayName and displayId logic

## [2026-03-09] - root@0.8.1, @chatic/web@0.7.1

### Features

- (onboarding) add app screenshot images to onboarding steps

### Chores

- update primary color scheme

## [2026-03-09] - root@0.8.0, @chatic/landing@0.1.0

### Features

- support desktop browser
- add continue in browser button

### Refactor

- (deeplink) add new exports

## [2026-03-09] - root@0.7.0, @chatic/web@0.7.0

### Features

- publish page

### Refactor

- extract success components for room and workspace creation

## [2026-03-08] - root@0.6.0, @chatic/web@0.6.0

### Features

- add onboarding modal

### Refactor

- simplify onboarding logic and improve modal animation
- refactor onboading

## [2026-03-06] - root@0.5.0, @chatic/web@0.5.0

### Features

- implement dynamic storage adapter with native DB caching for mobile

### Bug Fixes

- send read on mount using channel lastChat$.chatNo

## [2026-03-05] - root@0.4.0, @chatic/web@0.4.0, @chatic/admin@0.2.0

### Features

- setup landing app folder
- migrate landing from clipbiz
- setup landing
- update landing page
- integrate deeplink to landing
- centralize favicon

### Other

- ci: add landing project to deploy workflows

## [2026-03-05] - root@0.3.0, @chatic/web@0.3.0

### Features

- add useDeleteChannel, handle channel-deleted event in ChatRoomPage and useMyChannels
- add 10s timeout and retry to useMyChannels channel list
- add delete loading state, skip duplicate join create events

### Chores

- bump chatic-sockets-api to 0.26.123 and update lock files

## [2026-03-04] - root@0.2.0, @chatic/web@0.2.0

### Features

- update lastChat$ in channel list on send/receive message
- improve chat UX - system message style, member count badge, read event handling
- emit auth token on websocket reconnect

## [2026-03-04] - No version updates

### Features

- (auth) add support for oauth endpoint override

### Refactor

- (api) update invite login endpoint
- (auth) update login with invite code logic

## [2026-03-04] - root@0.1.0, @chatic/web@0.1.0, @chatic/admin@0.1.0

### Features

- update invite code on admin
- (deeplinks) add alias and type to CreateDeeplinkDialog
- (deeplinks) add support for invite links with environment variables

All notable changes to this project will be documented in this file.

# ADR-0457: A DoU Studio profile picks its server and its screen apart, and flags a mismatch

> Status: Accepted · Decided: 2026-12-23 · Implemented: `feat/studio-local-server`
> · Scope: `apps/desktop-studio` (Environment tab, `studio/local_server.rs`, `studio.get`)

## Context

DoU Studio already had the two pieces a person needs to point a profile somewhere else: an env file per
profile, copied to the profile's `dou.env`, which sets the addresses the profile's engine uses, and the
app source, which sets the web the profile's window shows. Both sat under Advanced, named by their file
and their source kind, and nothing told the person when the two pointed at different servers.

The DoU backend harness runs the relay and a customer cloud on one computer behind a single entry,
`http://127.0.0.1:18000`. Using it from Studio needs both pieces at once: the engine on the harness, and a
web built for it. A web talks only to the server it was built for, so a profile whose screen and engine
use different servers shows one set of chats while the agent reads another.

Two rules of a release build stay as they are. It never serves a local folder as the main window, and it
refuses a `localhost` source saved in `app.json`, so a saved file cannot turn the trusted shell to any
local server.

## Decision

**The Environment tab picks a server (production, development, local) and a screen (production web,
development web, local web) for the focused profile. Picking a server moves the screen with it; the
screen can be changed alone. When they differ, the tab says so and offers one button that moves the
screen back to the server's web.**

- **Each server has profiles of its own.** Production and development are the profile's stages, as
  before. The local server is a profile of the window's stage whose `dou.env` is an env bundle the Studio
  carries, every address under the harness entry and no secret. Picking local shows such a profile, or
  creates one named "Local server" and writes the bundle before its engine starts; picking production or
  development from it shows a profile of that stage that is not a local one. The bundle overrides every
  address key the engine build bakes in, checked by a test against the CLI build's key list, and the
  engine runs with push off while it is on.
- **No profile is turned into a local one.** The profile that was shown keeps its folder, account and
  env file, so node data, device id and vault never cross from a real server to the local one.
- **A mismatch is computed, not stored.** The engine's server is local while the bundle is on, else the
  stage; the screen's server comes from the web's origin, with `localhost` and a folder read as local.
  `studio.get` carries both and the mismatch, so an agent can check them before it verifies anything. It
  cannot change the server, which restarts the engine; it changes the screen through `app_source`, as
  before.
- **A restart is a mismatch like any other.** The local web is not saved, so after a restart the screen
  is back on the default web while the engine stays local. The tab shows the mismatch and opens the local
  web again in one click, rather than relaxing the rule on saved `localhost` sources.
- **Studio reads the local server, it does not run it.** It asks the entry's `GET /` and, when nothing
  answers, shows the steps and the terminal commands to start it.

## Consequences

- The local server profile can sit on the local server for days without touching the person's other
  profiles or their env files, and a session signed in on a real server never reaches the local one.
- The local server profile is a numbered profile of the stage folder, told apart by the first line of its
  env file. It shows in the profile list like any other; deleting it deletes its local data only.
- A person's own env file is never replaced: a local server profile is always one the Studio made.
- A `localhost` web built for the development server reads as local, so the mismatch notice misses it.
  The Studio cannot read which server a web was built for.
- Starting and stopping the harness from Studio, picking its clone and checking Node and Docker, is left
  for a later decision; so is saving the local web per profile, which would need a narrower rule for
  saved `localhost` sources.
- The panel copy uses plain words: the engine is "background", the harness is "local server", the env file
  is "server settings" outside Advanced.

Details: [Studio state § Server and screen](../../apps/desktop-studio/docs/shell/studio.md#server-and-screen).

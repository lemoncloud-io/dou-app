# ADR-0468: Studio agents start with theme, app settings, checkout and page input allowed

> Status: Accepted · Decided: 2026-12-28 · Implemented: `feat/studio-agent-defaults`
> · Amends: the defaults in decision 3 of
> [ADR-0404](./0404-studio-controls-go-through-one-shell-state.md) and the default in decision 4 of
> [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md)
> · Scope: `apps/desktop-studio/src-tauri/src/studio/state.rs`, the tool descriptions in `apps/cli/src/mcp`

## Context

DoU Studio keeps a table of areas an agent may use. ADR-0404 started the agent with watching, the screen,
the network and notifications; ADR-0426 added `input` and kept it off. Studio is a tool for building and
testing DoU with an agent, and an agent connected to a new profile could look at the page but not press
anything, change the theme or pick a checkout mode until the person had turned on each area by hand.

## Decision

1. **`theme`, `app`, `checkout` and `input` start allowed**, beside `screen`, `net`, `notify`, `logs`,
   `events` and `shot`.
2. **`env`, `eval` and `chat` still start off.** `env` changes the source of the profile's page: a page
   on a local port then receives that profile's bridge and vault, so a signed-in account would be open to
   whatever serves the port. `eval` ([ADR-0428](./0428-agent-page-scripts-run-only-on-a-studio-profile-showing-a-local-web.md))
   and the separate agent deploy switch
   ([ADR-0443](./0443-agent-deploys-are-off-per-profile-and-studio-deploys-through-engine-methods.md)) keep
   their decisions, and `chat` has no method.
3. **Only a person widens the table, as before.** An agent may turn an area off and never on, whether it was
   off from the start or a person turned it off.
4. **A stored table is not migrated.** `studio.json` holds the table, and nothing in it tells an area the
   person turned off from one that was never on. A profile with the file keeps its values; one without it, or
   with a file that cannot be read, takes the new defaults, so an update alone opens the four areas there,
   including any the person had turned off in a file that no longer parses.

## Alternatives

- **Allow `env` too.** It would save one more switch, at the price of handing a signed-in profile's bridge
  and vault to a local page.
- **Turn the four areas on in stored tables.** It would undo a choice the person may have made.
- **Keep `input` off and allow the other three.** Pressing and typing is what an agent needs most to check
  a screen, so the switch would still be the first thing everyone turns on. ADR-0426 kept input out of
  `screen` because posting as the person must not be on by default; this decision gives that up and keeps
  the separate switch, so a person can still close it alone.

## Consequences

- An agent can send a message as the person: `page_type` and Enter, or a click on Send, goes through the
  page and not through the room posting permission. `dou connect claude` still puts `page_type` and
  `page_key` in Claude Code's `permissions.ask`; `page_click` is not in that list, and another client asks
  only as its own policy says. A person who does not want this turns `input` off for the profile.
- An agent can change the app's settings and reload the page, and choose the checkout mode and sandbox. With
  `input` allowed as well, it can turn web checkout on and click the button that opens it; the shell does not
  tell that button from any other.
- A `studio.json` written before `input` existed does not name it, so `input` reads as allowed there after
  the update, while the Agent tab shows the switch off and `studio_get` leaves the area out, until it is set
  once.
- Studio and the `dou` command are released apart, so for a while a tool description can name defaults the
  installed Studio does not have. The table `studio_get` answers is the one in force for every area it names.

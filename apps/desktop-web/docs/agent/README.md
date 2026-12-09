# agent

The **Claude** page (`src/app/features/agent/`, route `/settings/agent`): it connects Claude Code and Claude Desktop to
the DoU engine the desktop app runs, the same way the Tauri app's Agent panel does. The page talks only to the shell,
through `window.electronAPI.agent.request` (`getAgentApi()` in `@chatic/host-web-desktop-shell`); the shell answers
from the engine's socket. The request and answer shapes, and what the shell refuses, are in
`libs/host/desktop/README.md` § Claude connection.

## When the page exists

The Settings entry is drawn only when the shell has the agent API and the engine is part of this build (the state is
anything but `absent`). A browser tab, a Windows build and a release with the engine switch off never show it. A
build that has the engine but whose window holds the session on this launch still shows it, because the page is
where the person learns why Claude is not available and what to do.

## Connection

One status line comes first, in this order:

| Engine state                               | Line                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------- |
| request failed (engine restarting or gone) | DoU is off, it restarts shortly                                                    |
| `starting`                                 | Starting DoU                                                                       |
| `page` with a reason                       | Claude is not available in this run, and what to do for that reason                |
| `serving`, no Claude app connected         | Connect a Claude app                                                               |
| `serving`, access `off`                    | Claude cannot see anything yet, with a button to Permissions                       |
| `serving`                                  | Claude can use DoU, and where it may read and post (every room or the picked ones) |

The `page` reasons are grouped (`utils/engineReason.ts`): the first launch after an update (`not-moved`), no
sign-in, a build without a server address, a vault the engine could not read safely, an engine that stopped, and a
fallback for a reason this page does not know yet.

A fresh profile has no engine settings file, and the engine then allows **write on every room**. Right after the first
Connect the status line therefore says Claude reads every room and may post in any of them; Permissions narrows it.

Each Claude app is a card with its status badge and one button:

| Status           | Badge                    | Button                                                    |
| ---------------- | ------------------------ | --------------------------------------------------------- |
| `not-registered` | Installed                | Connect                                                   |
| `different`      | Another DoU is connected | Connect — the shell asks in an OS dialog before replacing |
| `registered`     | Connected                | Disconnect                                                |
| `not-installed`  | Not on this computer     | Claude Code only: Copy command (the shell writes it)      |
| `unreadable`     | Could not check          | none                                                      |

`different` offers Connect rather than Disconnect: disconnecting removes only this profile's registrations, so it
would leave the other DoU in place and change nothing. A Connect that the engine answers with a conflict is sent
again with `replace`, and the shell's dialog decides; a refusal comes back as `not_allowed` with the shell's own
words, shown as they are. The page never sees a file path or the command line: the copy happens in the shell.

The page reads the state, the connectors and the settings every three seconds through React Query
(`refetchInterval`), which stops while the window is hidden, and again after every action.

## Errors

The shell answers with a code. `not_allowed` and `bad_params` carry text meant for the person and are shown as
they are; every other code has its own line here (`agent.error.*`), so engine messages that may name a home folder
never reach the page.

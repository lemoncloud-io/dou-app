# agent

The **Claude** page (`src/app/features/agent/`, route `/settings/agent`): it connects Claude Code, Claude Desktop and Codex to
the DoU engine the desktop app runs, the same way the Tauri app's Agent panel does. The page talks only to the shell,
through `window.electronAPI.agent.request` (`getAgentApi()` in `@chatic/host-web-desktop-shell`); the shell answers
from the engine's socket. The request and answer shapes, and what the shell refuses, are in
`libs/host/desktop/README.md` § Claude connection.

## When the page exists

The Settings entry is drawn only when the shell has the agent API and the engine is part of this build (the state is
anything but `absent`). Windows follows the same rule. Browser tabs and builds with the engine disabled hide it. A
build that has the engine but whose window holds the session on this launch still shows it, because the page is
where the person learns why Claude is not available and what to do.

## Connection

One status line comes first, in this order:

| Engine state                               | Line                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------- |
| request failed (engine restarting or gone) | DoU is off, it restarts shortly                                                    |
| `starting`                                 | Starting DoU                                                                       |
| `page` with a reason                       | Claude is not available in this run, and what to do for that reason                |
| `serving`, no app connected                | Connect an app                                                                     |
| `serving`, access `off`                    | Claude cannot see anything yet, with a button to Permissions                       |
| `serving`                                  | Claude can use DoU, and where it may read and post (every room or the picked ones) |

The `page` reasons are grouped (`utils/engineReason.ts`): the first launch after an update (`not-moved`), no
sign-in, a build without a server address, a vault the engine could not read safely, an engine that stopped, and a
fallback for a reason this page does not know yet.

A fresh profile has no engine settings file, and the engine then allows **write on every room**. Right after the first
Connect the status line therefore says Claude reads every room and may post in any of them; Permissions narrows it.

Each app (Claude Code, Claude Desktop, Codex) is a card with its status badge and one button:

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

The Codex card connects through the Codex CLI (`codex mcp add`), which writes `~/.codex/config.toml`; the engine adds no
tool rules for Codex, so Codex asks under its own approval policy, and a new Codex session picks the server up. The
page title and the Permissions and Activity wording still say Claude; those settings apply to Codex the same way.

The page reads the state, the connectors and the settings every three seconds through React Query
(`refetchInterval`), which stops while the window is hidden, and again after every action.

## Permissions

The tab edits the engine's settings file through the shell: the access level (off, read only, read and post,
everything), the rooms Claude may read (every room, or picked ones), the rooms it may post in (shown for read and post
and for everything), and, under **Posting limit**, posts per minute (1–600) and per hour (1–10,000, never fewer than per minute).

- The form is a draft over the last answer. The three-second refresh keeps reading, but the form shows the draft until
  Save or Revert, so a refresh never overwrites what the person is changing.
- Rooms to post in are offered only from the rooms Claude may read, and a picked room that Claude may no longer read is
  dropped on save. "Every room it may read" is sent as `*` only when Claude may read every room; with picked read rooms it is sent as that same list, because the engine refuses a post room it may not read.
- Saving sends the whole draft with the page's language. The shell previews it, asks in an OS dialog only when it widens
  access, and answers with the settings it saved, which replace the draft. A refused widening or a setting the engine
  rejects keeps the draft and shows the shell's or the engine's words.
- The room list comes from the engine's `rooms_list` tool, which the engine records in its activity log like any tool
  call (the Tauri app does the same; the engine has no unrecorded room list). So the tab asks for it once per visit and
  after a save, and not at all while access is off, when the engine would refuse it and log a blocked call. With access
  off the tab says to allow reading and save first. Room titles are shown as text only. The list appears only under
  "Only the rooms I pick" (and, for posting, when "Every room it may read" is off). A room the engine lists without a
  title is named the way the room list names it, from the channels this app has seen (`useKnownChannelsStore`): the
  other person of a direct message, "You" for the room with yourself (also when its title is `#self`), else "Untitled
  room". The Save and Revert bar stays at the bottom of the window while the page scrolls.

## Activity

The tab lists the engine's activity log (`dou/activity`, the latest 200), newest first, read every three seconds while
the window is visible. Each entry has its time, a kind badge (read, posted, window, asked), a sentence built from the
tool name and the room's title (from the list the Permissions tab read, while it is still cached after coming here straight from
that tab; "a room" otherwise, so this tab adds nothing to the log it shows), and, for a refused
call, the reason. A tool this page does not know reads "Used <tool>".

- The kind buttons filter the list; "All" shows everything.
- **Delete** on an entry and **Delete all** go to the shell, which asks in an OS dialog every time; there is no page
  dialog, so a page cannot delete without the person. A refusal shows the shell's words and keeps the list. An entry
  the engine no longer has (it restarted) answers zero deleted, and the page says the entry was already gone.
- Entries without an id (older engines) have no Delete button. The log lives in the engine's memory and is cleared
  when it restarts; message text is never in it.

## Errors

The shell answers with a code. `not_allowed` and `bad_params` carry text meant for the person and are shown as
they are; every other code has its own line here (`agent.error.*`), so engine messages that may name a home folder
never reach the page.

# desktop-web docs

How `apps/desktop-web` behaves now — the web client the Electron shell (`apps/desktop`) loads. Build,
run and deploy commands are in the root [`README.md`](../../../README.md); decisions and their cost
are in [`docs/adr/`](../../../docs/adr/).

## Categories

| Category                   | What belongs there                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| [`agent/`](./agent/)       | The Claude page: connecting Claude Code and Claude Desktop to the desktop app's engine                 |
| [`auth/`](./auth/)         | How a person gets signed in, and what the app refuses to take as a sign-in                             |
| [`chat/`](./chat/)         | The home screen's conversation surfaces: the sidebar lists, 1:1s, the room and composer                |
| [`shell/`](./shell/)       | The frame around the conversation: rails, sidebar drawer, trailing panels, stacking                    |
| [`settings/`](./settings/) | The Settings page (notifications, the mini apps, About, reporting a problem) and the Appearance popup  |
| [`account/`](./account/)   | The account hub: the relay profile, owned clouds, and the terms and privacy policy                     |
| [`places/`](./places/)     | One place from outside the rail: its settings page, my profile in it, and the bulk channel manager     |
| [`pairing/`](./pairing/)   | Device pairing: a browser's sign-in code, approving it, and the account's devices                      |
| [`storage/`](./storage/)   | Where the app keeps its own state between loads, and how a feature picks a store                       |
| [`host/`](./host/)         | What the app asks of the window it runs in — the desktop app or a browser tab — through its host ports |
| [`runtime/`](./runtime/)   | What runs under every route: the connection host, credential refreshers, background sync, routes       |
| [`tooling/`](./tooling/)   | How the page is built, and what exists only in a development build                                     |

A document goes in the category whose name answers "is this about that?" on its own. A topic that
fits none of them is a new category with its own `README.md`, not a file directly in this folder.

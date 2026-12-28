# ADR-0404: Studio controls go through one shell state

> Status: Accepted · Decided: 2026-12-07 · Builds on: [ADR-0400](./0400-the-tauri-app-is-one-desktop-app-whose-engine-holds-the-one-session.md), [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md) · Amended by: [ADR-0468](./0468-studio-agents-start-with-theme-app-settings-checkout-and-page-input-allowed.md) (the defaults in decision 3) · Scope: `apps/desktop-tauri/`

## Context

The Tauri app gains a Studio: a panel beside the DoU web that changes the environment the web runs in, such as the device size, the network, how pushes show, the app's settings, checkout and a theme over the design tokens. Three callers want the same controls: a person in the Studio panel, an agent through the dou MCP tools, and scripts through `dou-shellctl`. The virtual shell (`@lemoncloud/hybrid-shell`) already offers most of these controls to scenarios and agents, under its own names.

An agent that can turn the network off or show a push is useful for testing; an agent that can change the app's settings, checkout or source can do more than a person expects. ADR-0391 settled that only a person widens what an agent may do.

## Decision

1. **One state in the shell.** Every Studio change goes through one state in the Rust shell, kept in the profile's `studio.json`. The Studio view (Tauri commands), `shell.sock` (`studio.get`, `studio.set`, `studio.events`, `studio.push`) and the MCP tools built on `shell.sock` all call the same functions, which validate the key and the value, change the state, apply it to the web view and record an event.
2. **The virtual shell's names.** Keys and methods use the virtual shell's names and meanings where it has them (`net.offline`, `device`, `push`, events read after a cursor), so one scenario runs against either shell.
3. **Only a person widens the agent table.** Each area (screen, theme, app, checkout, env, notify, net, logs, events, chat, shot) is allowed or not for agents. Watching and the screen, network and notifications start allowed; the app's settings, theme, checkout, the source and chat start off. A call from `shell.sock` acts only in an allowed area and may turn an area off but never on; the Studio view changes the table. ADR-0391 decision 3 holds for the Studio.
4. **The network control reaches the web view here.** Going offline and adding latency wrap the web view's requests and sockets. The engine holds the session and its own socket (ADR-0400), so the same control for the engine is a separate change.

## Alternatives

- **MCP tools run scripts in the web view directly.** Quick, but they bypass the agent table and leave no record of what changed or who changed it.
- **The state lives only in the Studio page.** An agent could not act while the panel is folded or closed, and two pages would disagree about the state.
- **Names of our own.** Every scenario would be written twice, once for the virtual shell and once for this app.

## Consequences

- The Studio panel, the MCP tools and `dou-shellctl` show the same state and the same refusals, and the event list shows who changed what.
- The shell now injects `CHATIC_APP_CONFIG_BAG`, as the phone shell does, so the app settings the web stored with the shell come back to it at start.
- Until the engine has its own switch, an offline web view still shares a live engine session; tests that need the whole app offline wait for that change.

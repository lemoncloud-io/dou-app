# shell

The frame around the conversation: the cloud-and-place rail, the nav rail, the sidebar column (or drawer), the
trailing panels, and how they share the window at each width. `DesktopLayout`
(`src/app/features/chat/components/DesktopLayout.tsx`) owns the frame. The shared pieces are in
`src/app/shared/components/` and `src/app/shared/hooks/`; the ones with no runtime, shell or copy dependency
(`RailTile`, `ScrollHint`, `useViewportNarrow` and its widths) are in `@chatic/design-system-components-desktop`,
and the screen blocks built from them (`PageShell`, the skeletons, the toast stack, the error screen) are in
`@chatic/design-system-patterns-desktop`.

## Documents

- [trailing-panels.md](./trailing-panels.md): the thread, settings, profile and debug
  panels. Their width, and how they cover the chat below 1280px.
- [nav-rail.md](./nav-rail.md): the Home, Notifications, Channels and DM destinations, and the account
  menu under them.
- [cloud-rail.md](./cloud-rail.md): the cloud switcher at the top of the left rail, the clouds' names, and
  what a failed switch says.
- [place-rail.md](./place-rail.md): the place tiles, and making, editing and deleting a place from the rail.
- [layering.md](./layering.md): the one stacking scale.
- [failure-toasts.md](./failure-toasts.md): what a failure toast says, and the server's words under it.
- [recovery.md](./recovery.md): the error screen, the connection banner, wake recovery and the
  wedged-socket reload, and the update banner.

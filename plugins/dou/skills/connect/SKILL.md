---
name: connect
description: Connect DoU to Claude on this computer — install the dou command, then run dou setup, which signs in with a code approved on another device or sent to the phone, picks the cloud and place, keeps DoU running and registers it with Claude. Use when the person asks to connect, set up or link DoU, for example "connect DoU", "dou 연결해 줘" or "두유 연결해 줘".
---

# Connect DoU

DoU reaches Claude through the `dou` command on this computer. `dou setup` does the whole setup in one go and skips
what is already done. Tell the person in one line what it will do, then run it.

## Rules

- Never install anything without asking first. The only install command you may run is DoU's own install script in
  step 1, and only after the person says yes.
- Change what Claude may do in DoU only with the `settings_update` tool, and only when the person asks; it shows each
  change in the chat for their approval. Do not run `dou rooms` with options, do not answer a `dou` prompt for the
  person, do not run `dou` under a pseudo-terminal (`script`, `expect` or similar), and do not edit `settings.json` in
  the DoU profile.
- Do not run `dou logout` or `dou uninstall`; they need the person at a terminal.
- If you have no shell, or your shell runs in a sandbox rather than on the person's own computer (Claude Desktop chat,
  claude.ai, Cowork), do not run anything: give the person `dou setup` to run in Terminal and ask them to paste the
  output back.

## 1. Find `dou`

Run `command -v dou`.

- Found: use `dou` for the rest of the steps.
- Not found: offer to install it, and run the install only after the person says yes:

    ```sh
    curl -fsSL https://github.com/lemoncloud-io/dou-app/releases/download/cli/install.sh | sh
    ```

    It installs `dou` to `~/.local/bin/dou`. If that folder is not on `PATH`, use the full path `~/.local/bin/dou` and
    tell the person to add the `export` line the script prints to their shell profile.

## 2. Run `dou setup`

Start `dou setup --json` as a background command (in Claude Code, `run_in_background`) and read its output as it
arrives. It prints one JSON line per step:

| Line                                                   | What to do                                                                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{"event":"code","code":"…","expiresAt":"…"}`          | show the code right away (an 8-digit code reads more easily as `0734 4168`) and the expiry; the person approves it in DoU on a phone or the web app that is already signed in |
| `{"event":"ended","phase":…}` or `{"event":"stopped"}` | say plainly which step stopped and why, and offer to run `dou setup` again                                                                                                    |
| `{"event":"step","step":"cloud"/"place","choices":n}`  | when `choices` is more than 1, name the one it picked and say the person can switch with `dou cloud --id` / `dou place --id`                                                  |
| `{"conflict":[…]}`                                     | a DoU registration with the same name points to another profile; see below                                                                                                    |
| `{"event":"ready",…}`                                  | done; go to step 3                                                                                                                                                            |

The person may prefer a code by SMS instead: run `dou setup --json --method phone --phone <number>` (a number starting
with `+` carries its country; otherwise add `--country KR` or similar). It prints `{"event":"code_sent"}` and then
`{"event":"waiting"}`; ask for the 6-digit code, then run `dou setup --json --method phone --phone <number> --code <code>`. Do not repeat the code back.
If you cannot run a command in the background, ask the person to run `dou setup` in Terminal, which shows the code as a
QR.

Each profile has its own registration: `dou` for `~/.dou/prod`, `dou-<folder>` for any other profile folder
(`dou-prod-2`). A conflict means a registration with this profile's name points at another folder, most often an
older `dou` made from a second profile. When its `profile` is not under `~/.dou/`, the person is most likely connected
through the DoU app, so stop and say so, because replacing it would cut that connection. Otherwise tell them to run
`dou connect claude` in their own terminal, where it asks before replacing.

## 3. Finish

Tell the person, in two or three short lines:

- Restart Claude (in Claude Code, `/mcp` reconnects without a restart) so it loads DoU.
- Claude can read every room now. The first time it sends, replies, mentions or reacts, it shows the post here and
  waits for their approval; choosing "don't ask again" keeps that tool allowed.
- To change which rooms Claude reads or posts in, they just ask in the chat (for example "read only the develop room");
  Claude shows the change and they approve it there.

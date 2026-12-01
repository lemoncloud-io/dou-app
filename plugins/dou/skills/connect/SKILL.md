---
name: connect
description: Connect DoU to Claude on this computer — check the dou command, sign in by approving a code on another device, keep DoU running and register it with Claude. Use when the person asks to connect, set up or link DoU, for example "connect DoU", "dou 연결해 줘" or "두유 연결해 줘".
---

# Connect DoU

DoU reaches Claude through the `dou` command on this computer. It signs in, keeps a small background service and
registers itself with Claude. Walk the person through it one step at a time and tell them what each step does before
you run it.

## Rules

- Never install anything without asking first. The only install command you may run is DoU's own install script in
  step 1, and only after the person says yes.
- Never widen what Claude may do in DoU. Rooms and the access level are chosen by the person with `dou rooms` in their
  own terminal, which asks them to confirm. Never run `dou rooms` with options yourself, never answer a `dou` prompt for
  the person, never run `dou` under a pseudo-terminal (`script`, `expect` or similar), never edit `settings.json` in the
  DoU profile, and never add DoU's tools to Claude's own allow list.
- Do not run `dou logout` or `dou uninstall`; they need the person at a terminal.
- If you have no shell, or your shell runs in a sandbox rather than on the person's own computer (Claude Desktop chat,
  claude.ai, Cowork), do not run anything: give the person the commands below to run in Terminal, one at a time, and
  ask them to paste the output back. In Terminal, `dou login` draws the code as a QR as well.

## 1. Find `dou`

Run `command -v dou`.

- Found: use `dou` for the rest of the steps.
- Not found: offer to install it, and run the install only after the person says yes:

    ```sh
    curl -fsSL https://github.com/lemoncloud-io/dou-app/releases/download/cli/install.sh | sh
    ```

    It installs `dou` to `~/.local/bin/dou` (`DOU_INSTALL_DIR` changes the folder). If that folder is not on `PATH`, the
    script prints the `export` line to add; tell the person to add it to their shell profile, and use the full path
    `~/.local/bin/dou` until a new terminal picks it up. If the download fails, the first release may not be out yet:
    say so plainly and stop.

## 2. Check where things stand

Run `dou status --json` and read it as the `status` skill of this plugin describes. Skip the steps that are already
done:

- `signedIn` true skips step 3.
- `service` true skips step 4.
- An entry in `claude` for the Claude the person is using (`claude-code:` for Claude Code, `claude-desktop:` for Claude
  Desktop) skips step 5. An entry for the other one does not.

## 3. Sign in

`dou login --json` prints the code and then keeps running until the code is approved or expires, so it must not run in
the foreground: a foreground command shows its output only when it ends, and stopping it cancels the code.

- Start `dou login --json` as a background command (in Claude Code, `run_in_background`), then read its output until
  the line `{"event":"code","code":"…","expiresAt":"…"}` appears. If you cannot run a command in the background, ask the
  person to run `dou login` in Terminal instead.
- Show the code right away, and the time it expires. An 8-digit code reads more easily in two groups (`0734 4168`).
- Tell them to approve it in DoU on a device that is already signed in (their phone or the web app).
- Wait for the next line. `{"event":"done",…}` means signed in. `{"event":"ended","phase":…}` means the sign-in did not
  complete (denied, expired, lost or failed); offer to start again.

Only approval from another device works today; sign-in with a phone number and with Google are being added. If the
person has no other signed-in device, say so and stop.

If the person has more than one cloud or place, `dou cloud` and `dou place` list them; switch with `--id` only to the
one the person names.

## 4. Keep DoU running

Run `dou start`. On macOS it registers a background service so Claude can reach DoU after a restart. On other systems it
exits with code 2: tell the person to keep `dou serve` running in a terminal instead.

## 5. Register with Claude

Run `dou connect claude`. It registers DoU with Claude Code when the `claude` command is installed, and otherwise writes
Claude Desktop's config. On success it prints `{"connected":"claude-code"|"claude-desktop","name":…,"profile":…}`.

- If `connected` is not the Claude the person is using, say so: the `claude` command decided where it went.
- If it prints `{"conflict":[…]}`, a DoU registration with the same name points to another profile. Show its `command`
  and `profile`. When `profile` is not under `~/.dou/` (the `dou` command's profiles are `~/.dou/prod` and `~/.dou/dev`),
  the person is most likely connected through the DoU app: stop and say so, because replacing it would cut that
  connection. Otherwise tell them to run `dou connect claude` in their own terminal, where it asks before replacing.

## 6. Finish

- Tell the person to quit and reopen Claude so it loads DoU.
- Tell them what Claude may do now, from `agent` in step 2. A new profile starts at `off`: Claude can see nothing.
- To choose rooms, the person runs these in their own terminal; each shows the change and asks them to confirm:
    1. `dou rooms --tier read`, so Claude can see the room list (names, members, unread counts) but no messages yet.
    2. Ask Claude to list the rooms, then `dou rooms --allow <id>,<id>` with the rooms whose messages Claude may read.
       `--allow` replaces the whole list.
    3. Only for rooms Claude may send to: `dou rooms --tier write --write <id>,<id>`.
       You may write these commands out for them, but they run them.
- Advise them not to set DoU's write tools to "always allow".

# Upgrade check

Proves that a desktop update keeps the person signed in with the same account, device and clouds. It runs the real
Electron shell against a local `apps/desktop-web` dev server, in a throwaway home folder (`CFFIXED_USER_HOME`), so the
installed apps' data is never read or written; the run fails if the real dev `userData` vault changes.

```sh
UPGRADE_CHECK_UID=<dev debug-login email> UPGRADE_CHECK_PWD=<password> \
  node apps/desktop/scripts/upgrade-check/run.mjs --scenario page-relaunch
```

The account must be able to use the debug sign-in (`/auth/debug`) on the dev stage. The web's `VITE_*` endpoints are
read from the deployed dev web (`https://dou-dev.chatic.io`), or from the file named by `UPGRADE_CHECK_WEB_ENV`.

| Scenario           | Old launch                           | New launch                                                                                                | Passes when                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page-relaunch`    | the page holds the session, signs in | the same build                                                                                            | still signed in; vault user, clouds, device id, selected cloud and joined clouds unchanged                                                                                                                                                                                                                                                                                                                             |
| `engine-takeover`  | engine switch off, signs in          | engine switch on (`MAIN_VITE_ENGINE_SESSION=on`)                                                          | the above, a reload of the page is still signed in, and the shell offered the engine's held session                                                                                                                                                                                                                                                                                                                    |
| `mcp-tools`        | as `engine-takeover`                 | as `engine-takeover`                                                                                      | the above, and the engine's MCP socket lists tools, and so does the registered Claude pipe (`main.mjs` run by Electron as Node), before and after the main process closes every window                                                                                                                                                                                                                                 |
| `agent-connectors` | as `engine-takeover`, guest only     | as `engine-takeover`, with `HOME` set to the throwaway home and stub `claude` and `codex` first on `PATH` | the above, and pressing Connect on the Claude page for Claude Code, Claude Desktop and Codex writes the engine into the throwaway `.claude.json`, Claude Desktop config and `.codex/config.toml`, the engine lists all three as `registered`, the stubs were the `claude` and `codex` it ran, and the real `~/.claude.json`, `~/.claude/settings.json`, Claude Desktop config and `~/.codex/config.toml` do not change |

`agent-connectors` links the throwaway home's `Library/Keychains` to the real one: with `HOME` moved, macOS would not find the login keychain, the vault would read as unavailable and the window would keep the session. The real `~/.claude.json` and `~/.codex/config.toml` are checked for the throwaway folder's path rather than by size, because a running Claude Code rewrites the first all the time.

`--sabotage fresh-home` starts the second launch on an empty home, so the signed-in, vault user, device id and vault clouds checks must fail; run it after changing
the harness to see that its checks still fire. The harness is macOS-only (`CFFIXED_USER_HOME`, `Library/Application Support`),
keeps its throwaway folder short (`/tmp/uc-*`) so a unix socket path inside it fits, and stops before signing in when the
shell does not use the throwaway `userData`. The "old" launch is the current source with the engine switch off, not an
earlier release.

It prints `upgrade-check: pass` or `upgrade-check: fail — <reasons>`, exits 0 or 1, and writes the reasons to
`<tmpdir>/upgrade-check-last.json`. `--keep` keeps the throwaway folder for a look afterwards, with each launch's shell output (`home-<persona>-shell.log`), a screenshot and the page's console errors and warnings of a relaunch or reload that is not signed in (`<persona>-relaunch.png`, `<persona>-reload.console.txt`).

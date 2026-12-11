# DoU plugin for Claude

**Lets a person say "connect DoU" and have Claude walk them through it.** The plugin holds skills only. The work is
done by the [`dou` command](https://github.com/lemoncloud-io/dou-app/blob/develop/apps/cli/README.md), which signs in, keeps the engine running and registers DoU's MCP
server with Claude. MCP works without this plugin.

| Skill         | Answers                                                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dou:connect` | "connect DoU": finds `dou` (offers the install script when missing), then runs `dou setup` (sign-in by a code approved on another device or a phone code, cloud and place, background service, Claude registration with its permission rules) |
| `dou:status`  | "DoU status": reads `dou status --json` out in plain words                                                                                                                                                                                    |
| `dou:guide`   | "DoU guide": a short overview and a pointer to the guide the person's team shares                                                                                                                                                             |

## Rules the skills keep

- Nothing is installed without asking; the only install is DoU's own `curl … install.sh | sh`.
- Claude reads every room from the start and asks in the chat before it first posts; the person can keep that approval
  ([ADR-0397](https://github.com/lemoncloud-io/dou-app/blob/develop/docs/adr/0397-reads-are-open-and-posts-are-approved-in-the-chat.md)).
  Claude changes access only with the `settings_update` tool, which the person approves in the chat every time
  ([ADR-0398](https://github.com/lemoncloud-io/dou-app/blob/develop/docs/adr/0398-access-changes-are-approved-in-the-chat-every-time.md)).
- `dou logout` and `dou uninstall` are left to the person.
- Without a shell, Claude gives the person the commands to run instead of claiming to run them.

## Why there is no MCP server here

Where `dou` lives and which profile it serves differ per machine (`~/.local/bin` or another install folder; prod or dev
profile). `dou connect claude` knows both and registers `dou mcp --hub --profile <dir>` as `dou` for the default profile
(the [hub](https://github.com/lemoncloud-io/dou-app/blob/develop/apps/cli/docs/mcp/README.md#the-hub), which reaches every
profile of the stage with a `profile` argument) and `dou mcp --profile <dir>` as `dou-<folder>` for any other, so the
plugin defines no `mcpServers`.

## Layout

```
plugins/dou/
├── .claude-plugin/plugin.json
└── skills/
    ├── connect/SKILL.md
    ├── status/SKILL.md
    └── guide/SKILL.md
```

Skill frontmatter uses only `name` and `description`, so the same files load in Claude Code, Claude Desktop and Cowork.

## Check it

```sh
claude plugin validate --strict plugins/dou
claude --plugin-dir plugins/dou
```

In the session, `/dou:status` runs a skill directly, and `/reload-plugins` picks up edits.

## Distribution

The plugin reaches people only through an organisation's plugin catalog. This repository is not a marketplace and has no
`marketplace.json`. An organisation owner either uploads a zip of this folder or syncs a private marketplace repository
whose entry points here with a `git-subdir` source. Bump `version` in `plugin.json` with every change people should
receive.

The skills repeat the flags and JSON output of `dou setup`, `dou status`, `dou login`, `dou connect claude` and `dou rooms`; change
them together with those commands.

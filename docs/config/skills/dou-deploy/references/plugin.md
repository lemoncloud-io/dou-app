# plugin (Claude plugin `dou`)

Canonical: [`plugins/dou/README.md`](../../../../../plugins/dou/README.md). The plugin is a folder of skills with
no build. People get it from their Claude organisation's plugin library; this repository is not a marketplace.

## Status

```bash
git fetch origin develop
git show origin/develop:plugins/dou/.claude-plugin/plugin.json | grep '"version"'
git log --oneline -5 origin/develop -- plugins/dou
```

The `ListPlugins` tool shows which `dou` plugins the person has enabled on claude.ai (it shows no version).
More than one entry named `dou` means an old upload is still in the library: say so, and leave its removal to
the person on claude.ai.

## Prepare the version

A change people should receive bumps `version` in `plugins/dou/.claude-plugin/plugin.json`, in the same PR as
the skill change, merged through dou-ship. Publishing never edits files on its own.

If the skills now call a `dou` flag or read a JSON field that is new, the CLI release that has it must be out
first ([`cli.md`](./cli.md)): the `dou:connect` skill installs `dou` from the rolling `cli` release.

## Check

From a clean checkout of `origin/develop` (a worktree, not a branch with local edits):

```bash
claude plugin validate --strict plugins/dou
claude --plugin-dir plugins/dou        # try /dou:status and "connect DoU" against a dev profile
```

## Publish

In the Claude desktop app, call the `PublishPlugin` tool with `path` set to the absolute path of that
checkout's `plugins/dou` (the folder holding `.claude-plugin/plugin.json`) and `destination: organization`.
The tool lists the files and asks the person itself; nothing is sent before their yes. It uploads to the
person's shelf on claude.ai and submits to the organisation, where an administrator reviews it or it is
published at once.

Pass its result lines on as they are, and act on them:

| Result says                                       | Do                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------- |
| a plugin of this name is already in the uploads   | ask the person; only on their yes call again with `replace: true`     |
| the upload is not the plugin's current version    | the person makes it current and publishes on claude.ai; do not retry  |
| it can only be published from claude.ai           | the person publishes there; do not retry                              |
| an earlier submission is still waiting for review | report it; call again only after the person withdraws it on claude.ai |
| too many requests                                 | report the wait; call again only after it                             |

Without the tool (another client), the person, as an organisation owner, uploads a zip of `plugins/dou` on
claude.ai or syncs the organisation's private marketplace repository whose entry points at this folder with a
`git-subdir` source. Never zip or upload the folder by other means yourself.

## Record and roll back

There is no plugin tag or GitHub release yet. Report the version, the commit and where it stands (waiting for
review or published). To go back, revert the change on `develop` with a `version` bump (through dou-ship), then
publish as above.

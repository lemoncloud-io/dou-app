# ADR-0402: The mini-app dev tools make the starting project

> Status: Accepted · Decided: 2026-12-07 · Implemented: `docs/mini-app-author-guide`
> · Scope: `libs/mini-app/devtools` (`init`, `templates/`) · `libs/mini-app/sdk/skill/` ·
> `libs/mini-app/sdk/docs/guide/`
> · Amends: "It carries its own starting files" and the rejected "starter generator command" of
> [ADR-0355](./0355-the-mini-app-sdk-ships-a-skill-that-leads-an-author-by-questions.md)
> · Related: [ADR-0351](./0351-mini-app-dev-tools-are-a-package-beside-the-sdk-not-in-it.md)
> · Amended by: [ADR-0433](./0433-the-mini-app-dev-tools-make-and-check-meta-tags.md) — the assistant edits the meta tags in
> `index.html`, and `init` writes no manifest

## Context

The skill was meant for an author who has never built a web page, but it began with setup work that
author cannot judge: which framework to use, then nine starting files written by the assistant, then an
install. Every assistant wrote those files a little differently, nothing checked that they passed
`verify` before the author's first screen, and the author had to get the skill file into an assistant
before anything happened. The guide also stopped at "your own server" without saying when a page needs
one, and still described the dev package and the submission path as not ready.

## Decision

**`@lemoncloud/chatic-apps-devtools` gets an `init` command that makes a project which already runs,
and the skill calls it instead of writing starting files.**

- **One entrance.** `npx @lemoncloud/chatic-apps-devtools init my-quiz` makes the project, installs it,
  builds it and runs `verify` once, then tells the author to open an AI tool in the folder and say
  "start". An author who began from the skill file reaches the same project: the skill runs `init` at
  the start of stage 2.
- **It asks for the name and nothing else.** What the page does, its screens, its permissions and
  whether it needs a server are settled with the assistant in stage 1, in plain words, and the assistant
  edits the manifest. Options for those who know (`--template react`, `--permissions`, `--display`,
  `--orientation`) exist but are never asked.
- **The skill travels with the project.** `init` copies the installed SDK's skill to
  `.claude/skills/chatic-app/SKILL.md`, where Claude Code finds it, and the SDK's `AGENTS.md` to the
  project's top under a first line that points at the skill, for every other tool.
- **The starting files are the package's.** They live in `templates/` beside the command; the SDK and
  dev package versions are the ones `init` came with, so they cannot drift from a release. A test makes
  each template in a temporary folder, builds it and runs `verify` on it.
- **No integration layer in the project.** The page calls the SDK directly; only calls to the author's
  own server are gathered, in `src/api.ts`.
- **The guide says where a server meets DoU, not how to build one.** It decides with a table whether
  the page needs a server, lists what the server must keep (secrets, CORS origins, the user key), shows
  how the page calls it and how to try it on a phone. It names no provider and no provider's commands.
  `AGENTS.md` gains those rules, and the skill asks whether a server is needed instead of whether one
  is called.

## Alternatives

- **Keep the starting files in the skill.** Rejected: the assistant rewrites them each time, nothing
  checks them before the author starts, and a release has to update code blocks inside a document.
- **A separate `create-chatic-app` package.** Rejected: one more package to publish and keep, where the
  dev package already holds the author's commands, their messages in two languages and their tests.
- **Ask the author about the framework, permissions and display at `init`.** Rejected: an author who
  has never built a web page cannot answer them, and the assistant asks the same things again in stage 1.
- **Write how to build a server for a few providers.** Rejected: providers' screens and commands change
  faster than these documents, and an assistant writes the server for any provider once it has the
  rules.

## Consequences

- `init` works from the dev package's release after 0.1.0; the guide's `npx` command fails until that
  release is published.
- The dev package publishes `templates/`, and its `init` needs the SDK installed beside it, which `npx`
  fetches through the peer dependency. `init` copies whichever SDK that resolves, so the SDK release that
  carries the `init`-aware skill is published before the dev package release that adds `init`.
- `init` keeps a `MINIAPP.md` already in the folder, so the skill can run it in the folder where stage 1
  wrote the plan and a later conversation opened there picks up.
- Whether reactions from other people show in a page's `chat` reads has not been checked in the app, so
  the guide does not offer counting reactions as a way to share data without a server.
- Submission stays undecided: the author's part ends at the zip that `verify` passes.

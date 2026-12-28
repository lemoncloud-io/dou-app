# @chatic/tools

**The workspace's own Nx generators: `nx g @chatic/tools:<port|adapter|runtime-module|feature|app> <name>`.** When to
run which, and what to do after, is in [`docs/architecture/recipes.md`](../../docs/architecture/recipes.md).

- Each generator edits the files a new piece has to be registered in by anchoring on a line that is already there.
  When an anchor moves, the generator stops with `@chatic/tools: no <what> in <file>` instead of writing half a
  change; move the anchor in `src/<generator>/index.js` with the file.
- `src/generators.test.js` runs every generator on an in-memory copy of this workspace, so a moved anchor fails the
  gate before anyone runs the generator.
- The port generator adds no module state to `libs/runtime/core` and no name to the runtime facades: a new port is
  read as `runtime.ports().<port>`. `src/generators.test.js` checks both.
- Every project a generator makes carries a `layer:*`, a `platform:*` and a `formfactor:*` tag.
- `.github/workflows/harness-smoke.yml` makes an example port and an example feature on a clean checkout and runs the
  gate over them (`yarn gate --base HEAD --touched`: checks, lint and test in the projects they touched, typecheck in
  those and their dependents), so what the generators write is known to build on today's code. It
  commits nothing.

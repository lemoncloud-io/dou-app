# revert-ratchet

`open-issues.js` is the script behind `.github/workflows/revert-ratchet.yml`. When a pull request whose
title starts with `Revert` merges into `develop`, it finds the reverted pull request and opens an issue
labelled `ratchet`, once per revert. The reverted pull request is found from `Reverts #N` in the body,
`This reverts commit <sha>` in a commit, or the quoted title.

The issue does three things:

- proposes a candidate rule, built from the projects the reverted pull request touched;
- asks for an adversarial check before the rule is accepted: try to make the candidate fire on
  correct changes (recent merged pull requests, the code as it is) and narrow it until no
  counterexample is left;
- leaves the approval to a person.

A revert that nothing deterministic could have caught is closed with the reason written down.

```bash
node --test 'scripts/revert-ratchet/__tests__/*.test.js'
```

The workflow runs on every push to `develop`. `open-issues.js` asks GitHub which pull requests the pushed
commits came from and keeps the merged ones into `develop` with a `Revert` title; `revert.js` reads the
targets and writes the issue. GitHub may link a new commit to its pull request a moment late, so an
unlinked head commit is looked up five times, five seconds apart, and then by the number in its merge
message; a direct push waits those twenty seconds for nothing. A lookup that keeps failing fails the job
after the reverts that were found have their issues. The job checks out only this directory from `develop` and never runs a pull request's code.
The title, body and commit messages stay inside the script and never reach a shell.

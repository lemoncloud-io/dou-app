#!/usr/bin/env node
const fs = require('fs');

const { checkStoreNotes } = require('./notes');

const USAGE = `Usage: yarn mobile:release <command>

  plan [--json] [--from <ref>] [--to <ref>] [--bump auto|major|minor|patch] [--version X.Y.Z]
       [--build N] [--store-build N] [--no-prs] [--out <file>]
  dev [all|ios|android] --notes "<store notes>" | --notes-file <file> [--team-notes-file <file>]
      [--bump auto|major|minor|patch] [--version X.Y.Z] [--build N] [--dry-run]
  dev [all|ios|android] --tag <mobile-v tag> [--dry-run]   upload the platforms that tag is missing
  prod [all|ios|android] --tag <mobile-v tag> [--notes "<store notes>"] [--dry-run]
      ship a build that reached the dev app to the prod apps; cuts release/mobile-<major>.<minor>
  finish <mobile-v tag> [--env prod --results ios=uploaded,...] [--team-notes-file <file>]
  status
  check-notes <store-notes-file>
  ios-version --version X.Y.Z --build N

Read apps/mobile/docs/release/deploy.md for the release flow.`;

function checkNotes(file) {
    const result = checkStoreNotes(fs.readFileSync(file, 'utf8'));
    if (!result.ok) throw new Error(result.error);
    console.log(`store notes: ${result.length} characters`);
}

async function run(argv) {
    const [command, ...rest] = argv;
    if (command === 'plan') return require('./plan').main(rest);
    if (['dev', 'prod', 'finish', 'status'].includes(command)) {
        const release = require('./release');
        return release.run(argv, release.defaultDeps);
    }
    if (command === 'ios-version') return require('./ios-version').main(rest);
    if (command === 'check-notes') return checkNotes(rest[0]);
    console.log(USAGE);
    if (command && command !== 'help' && command !== '--help') process.exitCode = 1;
}

require('./io').runMain(module, run);

module.exports = { run, checkNotes };

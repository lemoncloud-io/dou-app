#!/usr/bin/env node
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const { readInput, record } = require('./lib.cjs');

const NAME = 'worktree-session-start';

const gitPath = (root, flag) => {
    const result = spawnSync('git', ['-C', root, 'rev-parse', '--path-format=absolute', flag], { encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim() : '';
};

const isLinkedWorktree = root => {
    const gitDir = gitPath(root, '--git-dir');
    const commonDir = gitPath(root, '--git-common-dir');
    return Boolean(gitDir && commonDir) && path.resolve(gitDir) !== path.resolve(commonDir);
};

const stopDaemon = root => {
    const child = spawn('npx', ['nx', 'daemon', '--stop'], { cwd: root, stdio: 'ignore', detached: true });
    child.on('error', () => undefined);
    child.unref();
};

const tune = (root, deps = {}) => {
    if (!isLinkedWorktree(root)) return { linked: false, changed: [] };
    const setup = require(path.join(root, 'scripts', 'worktree-setup.js'));
    const noDaemon = setup.planNoDaemon(root);
    const watchman = setup.planWatchmanConfig({ root, mainCheckout: setup.findMainCheckout(root) });
    const changed = [];
    if (['create', 'append'].includes(noDaemon.action)) {
        setup.applyNoDaemon(noDaemon);
        changed.push('NX_DAEMON=false in .env.local');
        (deps.stopDaemon ?? stopDaemon)(root);
    }
    if (watchman.action === 'create') {
        setup.applyWatchmanConfig(watchman);
        changed.push('.watchmanconfig');
    }
    return { linked: true, changed };
};

if (require.main === module) {
    const input = readInput();
    const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
    try {
        const result = tune(root);
        if (result.changed.length > 0) {
            record(NAME, { session: input.session_id, root, changed: result.changed });
            process.stdout.write(
                `${JSON.stringify({
                    hookSpecificOutput: {
                        hookEventName: 'SessionStart',
                        additionalContext: `worktree:setup was not run in this worktree; the session start hook wrote ${result.changed.join(' and ')}. Run yarn worktree:setup for the rest (local env files, node_modules).`,
                    },
                })}\n`
            );
        }
    } catch (error) {
        record(NAME, { session: input.session_id, root, error: error.message });
    }
    process.exit(0);
}

module.exports = { tune, isLinkedWorktree };

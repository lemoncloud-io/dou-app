#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { isMergedRevert, renderIssue, revertTargets } = require('./revert');

const LOOKUPS = 5;

const runGh = (args, input = '') =>
    execFileSync('gh', args, {
        input,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'inherit'],
    });

const pause = () => new Promise(done => setTimeout(done, 5000));

async function openIssues({ event, repo, gh = runGh, wait = pause, log = console.log }) {
    const json = args => JSON.parse(gh(args));
    const pullsOf = sha => json(['api', `repos/${repo}/commits/${sha}/pulls?per_page=100`]);

    const failed = [];
    const lookUp = async (sha, enough) => {
        let pulls = [];
        let error = null;
        for (let i = 1; i <= LOOKUPS; i += 1) {
            try {
                error = null;
                pulls = pullsOf(sha);
                if (enough(pulls)) return pulls;
            } catch (caught) {
                error = caught;
            }
            if (i < LOOKUPS) await wait();
        }
        if (error) failed.push(sha);
        return pulls;
    };

    const pulls = await lookUp(event.after, found => found.some(pull => pull.merged_at));
    if (!pulls.some(pull => pull.merged_at)) {
        const [subject] = (event.head_commit?.message ?? '').split('\n');
        const named = /^Merge pull request #(\d+)|\(#(\d+)\)$/.exec(subject);
        try {
            if (named) pulls.push(json(['api', `repos/${repo}/pulls/${named[1] ?? named[2]}`]));
        } catch {
            log(`#${named[1] ?? named[2]} in the pushed commit is not a pull request.`);
        }
    }
    for (const { id } of event.commits) {
        if (id !== event.after) pulls.push(...(await lookUp(id, () => true)));
    }
    const finish = () => {
        if (failed.length) throw new Error(`could not look up the pull requests of ${failed.join(', ')}`);
    };
    const reverts = [...new Map(pulls.filter(isMergedRevert).map(pull => [pull.number, pull])).values()];
    if (reverts.length === 0) {
        log('No merged revert in this push.');
        return finish();
    }

    const findOriginal = revert => {
        const commitMessages = gh([
            'api',
            '--paginate',
            `repos/${repo}/pulls/${revert.number}/commits?per_page=100`,
            '--jq',
            '.[].commit.message | @json',
        ])
            .split('\n')
            .filter(Boolean)
            .map(line => JSON.parse(line));
        const targets = revertTargets({ title: revert.title, body: revert.body ?? '', commitMessages });
        if (targets.numbers.length) return targets.numbers[0];
        for (const sha of targets.shas) {
            try {
                const found = pullsOf(sha).find(pull => pull.merged_at && pull.number !== revert.number);
                if (found) return found.number;
            } catch {
                log(`Could not look up the reverted commit ${sha}.`);
            }
        }
        if (!targets.revertedTitle) return null;
        const recent = json(
            `pr list -R ${repo} --state merged --base develop --limit 50 --json number,title`.split(' ')
        );
        return recent.find(pull => pull.title === targets.revertedTitle)?.number ?? null;
    };

    try {
        const description = 'Turn a mistake that reached develop into a rule or a test';
        gh(['label', 'create', 'ratchet', '-R', repo, '--color', '5319e7', '--description', description]);
    } catch {
        log('The ratchet label already exists.');
    }
    const titles = json(`issue list -R ${repo} --label ratchet --state all --limit 1000 --json title`.split(' ')).map(
        issue => issue.title
    );

    for (const revert of reverts) {
        if (titles.some(title => title.includes(`reverted in #${revert.number})`))) {
            log(`A ratchet issue for #${revert.number} already exists.`);
            continue;
        }
        const number = findOriginal(revert);
        let original = null;
        if (number) {
            const view = json(['pr', 'view', String(number), '-R', repo, '--json', 'number,title,files']);
            original = { ...view, files: view.files.map(file => file.path) };
        }
        const title = `Ratchet: catch what #${number ?? '?'} needed reverting (reverted in #${revert.number})`;
        const body = renderIssue({ revert: { number: revert.number }, original });
        log(
            gh(['issue', 'create', '-R', repo, '--title', title, '--label', 'ratchet', '--body-file', '-'], body).trim()
        );
    }
    finish();
}

if (require.main === module) {
    const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    openIssues({ event, repo: process.env.GITHUB_REPOSITORY }).catch(error => {
        console.error(error.message);
        process.exit(1);
    });
}

module.exports = { openIssues };

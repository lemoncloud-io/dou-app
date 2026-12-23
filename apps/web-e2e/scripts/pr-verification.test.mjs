import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
    BRANCH,
    buildBody,
    cleanupEvidence,
    folderFor,
    MARKER,
    MAX_ATTEMPTS,
    parseArgs,
    pushImages,
    readEvidence,
    readPullStates,
    selectImages,
    updateEvidence,
    upsertComment,
} from './pr-verification.mjs';

const scenario = fields => ({
    title: 'a scenario',
    spec: 'a.spec.ts',
    line: 1,
    project: 'chromium-android',
    tags: [],
    status: 'passed',
    expected: true,
    repeat: 0,
    metrics: [],
    screenshots: [],
    visualImages: [],
    ...fields,
});

const evidenceDir = scenarios => {
    const dir = mkdtempSync(join(tmpdir(), 'evidence-'));
    mkdirSync(join(dir, 'images'));
    for (const s of scenarios) {
        for (const image of [...s.screenshots, ...s.visualImages]) writeFileSync(join(dir, image.file), 'png');
    }
    writeFileSync(join(dir, 'summary.json'), JSON.stringify({ commit: 'abc1234', scenarios }));
    return dir;
};

const world = () => [
    scenario({
        title: 'offline send',
        tags: ['@chaos'],
        screenshots: [
            { caption: '01 offline', file: 'images/a-1.jpg' },
            { caption: '02 delivered', file: 'images/a-2.jpg' },
        ],
    }),
    scenario({ title: 'offline send', project: 'webkit-ios', tags: ['@chaos'], status: 'flaky' }),
    scenario({
        title: 'MY',
        tags: ['@visual'],
        status: 'failed',
        expected: false,
        error: 'Error: expect(page).toHaveScreenshot(expected) failed\n  more',
        visualImages: [
            { caption: 'my-expected.png', file: 'images/my-expected.png' },
            { caption: 'my-diff.png', file: 'images/my-diff.png' },
        ],
    }),
    scenario({
        title: '200 rooms',
        tags: ['@load'],
        metrics: [{ name: 'boot → first row', value: 3200, unit: 'ms' }],
    }),
    scenario({
        title: '200 rooms',
        project: 'webkit-ios',
        tags: ['@load'],
        metrics: [{ name: 'boot → first row', value: null, unit: 'ms' }],
    }),
];

test('parses publish and cleanup, and refuses a missing pr', () => {
    assert.deepEqual(parseArgs(['publish', '--pr', '12', '--evidence', 'a', '--evidence', 'b', '--run', '9']), {
        command: 'publish',
        pr: '12',
        evidence: ['a', 'b'],
        run: '9',
        dryRun: false,
    });
    assert.equal(parseArgs(['cleanup']).command, 'cleanup');
    assert.throws(() => parseArgs(['publish', '--evidence', 'a']), /--pr/);
    assert.throws(() => parseArgs(['publish', '--pr', '1']), /--evidence/);
});

test('picks visual diffs first, then each chaos end state, never a whole series', () => {
    const runs = readEvidence([evidenceDir(world())]);
    const picked = selectImages(runs).map(image => `${image.role}:${image.name}`);
    assert.deepEqual(picked, ['visual:web-e2e-my-expected.png', 'visual:web-e2e-my-diff.png', 'chaos:web-e2e-a-2.jpg']);
});

test('writes one marked comment with the verdict, failures, chaos, visual and load', () => {
    const runs = readEvidence([evidenceDir(world())]);
    const images = selectImages(runs);
    const body = buildBody({ runs, images, imageUrl: name => `https://img/${name}?run=9`, runUrl: 'https://run/9' });
    assert.ok(body.startsWith(MARKER));
    assert.match(body, /❌ Failed · web-e2e · `abc1234` · \[run\]\(https:\/\/run\/9\)/);
    assert.match(
        body,
        /\*\*MY\*\* \(chromium-android, `a\.spec\.ts`\): Error: expect\(page\)\.toHaveScreenshot\(expected\) failed/
    );
    assert.match(
        body,
        /\| offline send \| ✅ \| ⚠️ flaky \| <img src="https:\/\/img\/web-e2e-a-2\.jpg\?run=9" width="140"> \|/
    );
    assert.match(body, /\| 200 rooms \| boot → first row \| 3200 ms \| n\/a \|/);
    assert.match(
        body,
        /\| my · chromium-android \| <img src="https:\/\/img\/web-e2e-my-expected\.png\?run=9" width="160"> \| {2}\| <img src="https:\/\/img\/web-e2e-my-diff\.png\?run=9" width="160"> \|/
    );
});

test('updates the marked comment when there is one, and creates it otherwise', async () => {
    const calls = [];
    const api = async (path, init = {}) => {
        calls.push(`${init.method ?? 'GET'} ${path}`);
        if (path.includes('/issues/5/comments?')) {
            return [
                { id: 1, body: 'hi' },
                { id: 2, body: `${MARKER}\nold` },
            ];
        }
        if (path.includes('/issues/6/comments?')) return [{ id: 3, body: 'hi' }];
        return { id: 99 };
    };
    await upsertComment({ repo: 'o/r', pr: '5', body: 'new', api });
    await upsertComment({ repo: 'o/r', pr: '6', body: 'new', api });
    assert.deepEqual(calls, [
        'GET repos/o/r/issues/5/comments?per_page=100&page=1',
        'PATCH repos/o/r/issues/comments/2',
        'GET repos/o/r/issues/6/comments?per_page=100&page=1',
        'POST repos/o/r/issues/6/comments',
    ]);
});

const SCRIPT = new URL('./pr-verification.mjs', import.meta.url).href;
const gitIn = (dir, ...args) => execFileSync('git', ['--git-dir', dir, ...args], { encoding: 'utf8' }).trim();

const remote = () => {
    const bare = mkdtempSync(join(tmpdir(), 'bare-'));
    execFileSync('git', ['init', '-q', '--bare', bare]);
    gitIn(bare, 'config', 'uploadpack.allowFilter', 'true');
    return { bare, remoteUrl: `file://${bare}` };
};

const filesOn = bare => gitIn(bare, 'ls-tree', '-r', '--name-only', BRANCH).split('\n');
const commitsOn = bare => Number(gitIn(bare, 'rev-list', '--count', BRANCH));

const image = (name, content = name) => {
    const source = join(mkdtempSync(join(tmpdir(), 'image-')), name);
    writeFileSync(source, content);
    return { name, source };
};

const put = (remoteUrl, ...paths) =>
    updateEvidence({
        remoteUrl,
        message: 'seed',
        plan: () => ({ add: paths.map(path => ({ path, source: image('seed', path).source })) }),
    });

const now = () => Promise.resolve();

test('replaces its own images only: body images and other pull requests stay', async () => {
    const { bare, remoteUrl } = remote();
    await put(remoteUrl, 'pr-5/pr-body-shot.jpg', 'pr-55/web-e2e-other.jpg');
    const images = selectImages(readEvidence([evidenceDir(world())]));

    await pushImages({ pr: '5', images, remoteUrl, runId: '1' });
    assert.deepEqual(filesOn(bare), [
        'pr-5/pr-body-shot.jpg',
        'pr-5/web-e2e-a-2.jpg',
        'pr-5/web-e2e-my-diff.png',
        'pr-5/web-e2e-my-expected.png',
        'pr-55/web-e2e-other.jpg',
    ]);
    await pushImages({ pr: '5', images: images.slice(0, 1), remoteUrl, runId: '2' });
    assert.deepEqual(filesOn(bare), [
        'pr-5/pr-body-shot.jpg',
        'pr-5/web-e2e-my-expected.png',
        'pr-55/web-e2e-other.jpg',
    ]);
    assert.equal(commitsOn(bare), 3);

    await pushImages({ pr: '5', images: images.slice(0, 1), remoteUrl, runId: '3' });
    assert.equal(commitsOn(bare), 3);
});

test("never downloads another pull request's images", async () => {
    const { bare, remoteUrl } = remote();
    await put(remoteUrl, 'pr-1/a.png');
    const blob = gitIn(bare, 'rev-parse', `${BRANCH}:pr-1/a.png`);
    rmSync(join(bare, 'objects', blob.slice(0, 2), blob.slice(2)), { force: true });
    assert.throws(() => execFileSync('git', ['--git-dir', bare, 'cat-file', '-e', blob], { stdio: 'ignore' }));

    await pushImages({ pr: '2', images: [image('web-e2e-b.png')], remoteUrl });
    assert.deepEqual(filesOn(bare), ['pr-1/a.png', 'pr-2/web-e2e-b.png']);
});

for (const [title, seeded] of [
    ['a push that lost the race is put on top of the winner', true],
    ['two pull requests that both create the branch end up on it together', false],
]) {
    test(title, async () => {
        const { bare, remoteUrl } = remote();
        if (seeded) await put(remoteUrl, 'pr-9/old.png');
        const { source } = image('web-e2e-mine.png');
        const seen = [];
        await updateEvidence({
            remoteUrl,
            message: 'mine',
            wait: now,
            plan: async paths => {
                seen.push(paths);
                if (seen.length === 1) await put(remoteUrl, 'pr-1/theirs.png');
                return { add: [{ path: 'pr-2/web-e2e-mine.png', source }] };
            },
        });
        const before = seeded ? ['pr-9/old.png'] : [];
        assert.deepEqual(seen, [before, ['pr-1/theirs.png', ...before]]);
        assert.deepEqual(filesOn(bare), ['pr-1/theirs.png', 'pr-2/web-e2e-mine.png', ...before]);
        assert.equal(gitIn(bare, 'rev-list', '--max-parents=0', '--count', BRANCH), '1');
    });
}

test('eight pull requests publishing at once all keep their images', async () => {
    const { bare, remoteUrl } = remote();
    const publishers = Array.from({ length: 8 }, (_, i) => {
        const code = `import { pushImages } from ${JSON.stringify(SCRIPT)};
            await pushImages(${JSON.stringify({ pr: i + 1, images: [image(`web-e2e-${i}.png`)], remoteUrl })});`;
        return new Promise((done, fail) =>
            execFile(process.execPath, ['--input-type=module', '-e', code], error => (error ? fail(error) : done()))
        );
    });
    await Promise.all(publishers);
    assert.deepEqual(
        filesOn(bare),
        publishers.map((_, i) => `${folderFor(i + 1)}/web-e2e-${i}.png`)
    );
    assert.equal(commitsOn(bare), 8);
});

test('gives up after the last attempt, and never retries or forces a refused push', async () => {
    const { bare, remoteUrl } = remote();
    let asked = 0;
    const { source } = image('web-e2e-mine.png');
    const losing = updateEvidence({
        remoteUrl,
        message: 'mine',
        attempts: 3,
        wait: now,
        plan: async () => {
            asked += 1;
            await put(remoteUrl, `pr-1/${asked}.png`);
            return { add: [{ path: 'pr-2/web-e2e-mine.png', source }] };
        },
    });
    await assert.rejects(losing, /3 times in a row; nothing was published/);
    assert.equal(asked, 3);
    assert.equal(filesOn(bare).length, 3);
    assert.equal(MAX_ATTEMPTS, 12);

    writeFileSync(join(bare, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    asked = 0;
    const refused = updateEvidence({
        remoteUrl,
        message: 'mine',
        wait: now,
        plan: () => {
            asked += 1;
            return { add: [{ path: 'pr-2/web-e2e-mine.png', source }] };
        },
    });
    await assert.rejects(refused, /pre-receive hook declined/);
    assert.equal(asked, 1);
});

const pulls =
    states =>
    async (path, { body }) => {
        assert.equal(path, 'graphql');
        const asked = [...body.query.matchAll(/pullRequest\(number: (\d+)\)/g)].map(match => Number(match[1]));
        const repository = Object.fromEntries(
            asked.map(number => [`p${number}`, states[number] ? { number, state: states[number] } : null])
        );
        return { data: { repository }, errors: [{ message: 'some were not found' }] };
    };

test('cleanup removes only the folders of pull requests closed without merging', async () => {
    const { bare, remoteUrl } = remote();
    await put(
        remoteUrl,
        'README.md',
        'pr-1/a.png',
        'pr-2/a.png',
        'pr-2/b.png',
        'pr-3/a.png',
        'pr-4/a.png',
        'pr-22/a.png'
    );
    const api = pulls({ 1: 'MERGED', 2: 'CLOSED', 3: 'OPEN', 22: 'MERGED' });

    const dry = await cleanupEvidence({ repo: 'o/r', remoteUrl, api, dryRun: true });
    assert.deepEqual(dry, { removed: [2], unread: [4] });
    assert.equal(commitsOn(bare), 1);

    assert.deepEqual(await cleanupEvidence({ repo: 'o/r', remoteUrl, api }), { removed: [2], unread: [4] });
    assert.deepEqual(filesOn(bare), ['README.md', 'pr-1/a.png', 'pr-22/a.png', 'pr-3/a.png', 'pr-4/a.png']);
});

test('cleanup fails and removes nothing when no state can be read, and copes with no branch', async () => {
    const { bare, remoteUrl } = remote();
    const api = async () => {
        throw new Error('401');
    };
    assert.deepEqual(await cleanupEvidence({ repo: 'o/r', remoteUrl, api }), { removed: [], unread: [] });
    await put(remoteUrl, 'pr-1/a.png');
    await assert.rejects(cleanupEvidence({ repo: 'o/r', remoteUrl, api }), /nothing removed/);
    assert.deepEqual(filesOn(bare), ['pr-1/a.png']);
});

test('reads states a hundred at a time, and a failed batch leaves only its own unread', async () => {
    const numbers = Array.from({ length: 150 }, (_, i) => i + 1);
    const answer = pulls(Object.fromEntries(numbers.map(number => [number, 'CLOSED'])));
    let calls = 0;
    const states = await readPullStates({
        repo: 'o/r',
        numbers,
        api: async (...args) => {
            calls += 1;
            if (calls === 1) throw new Error('502');
            return answer(...args);
        },
    });
    assert.equal(calls, 2);
    assert.deepEqual([...states.keys()], numbers.slice(100));
});

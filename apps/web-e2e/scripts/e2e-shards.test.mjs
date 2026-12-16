import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { fileFilter, listSpecs, parseArgs, planShards, recordSeconds, SECONDS_FILE } from './e2e-shards.mjs';

const scenario = fields => ({
    spec: 'a.spec.ts',
    project: 'chromium-android',
    tags: [],
    durationMs: 1000,
    ...fields,
});

test('parseArgs reads a shard request and rejects an index outside the total', () => {
    assert.deepEqual(parseArgs(['--project', 'webkit-ios', '--index', '2', '--total', '3']), {
        project: 'webkit-ios',
        index: 2,
        total: 3,
    });
    assert.throws(() => parseArgs(['--project', 'webkit-ios', '--index', '4', '--total', '3']));
    assert.throws(() => parseArgs(['--project', 'webkit-ios', '--index', '1']));
    assert.throws(() => parseArgs(['--shard', '1/3']));
    assert.deepEqual(parseArgs(['--record', 'a', 'b']), { record: ['a', 'b'] });
    assert.throws(() => parseArgs(['--record']));
});

test('planShards puts the longest file first on the lightest shard', () => {
    const shards = planShards(['a', 'b', 'c', 'd', 'e'], 2, { a: 10, b: 9, c: 6, d: 4, e: 1 });
    assert.deepEqual(
        shards.map(shard => shard.files),
        [
            ['a', 'd', 'e'],
            ['b', 'c'],
        ]
    );
    assert.deepEqual(
        shards.map(shard => shard.seconds),
        [15, 15]
    );
});

test('planShards breaks ties by path and gives the same plan for the same input', () => {
    const files = ['c', 'a', 'b'];
    const first = planShards(files, 3, { a: 5, b: 5, c: 5 });
    assert.deepEqual(
        first.map(shard => shard.files),
        [['a'], ['b'], ['c']]
    );
    assert.deepEqual(planShards([...files].reverse(), 3, { a: 5, b: 5, c: 5 }), first);
});

test('planShards weighs a file with no recorded time at the median and ignores removed files', () => {
    const shards = planShards(['a', 'b', 'c', 'new'], 2, { a: 1, b: 7, c: 30, gone: 500 });
    assert.deepEqual(
        shards.map(shard => shard.seconds),
        [30, 15]
    );
    assert.deepEqual(shards[1].files, ['b', 'new', 'a']);
});

test('planShards weighs every file alike when nothing is recorded', () => {
    const shards = planShards(['a', 'b', 'c', 'd'], 2, {});
    assert.deepEqual(
        shards.map(shard => shard.files.length),
        [2, 2]
    );
});

test('planShards fails when a file would be planned twice', () => {
    assert.throws(() => planShards(['a', 'a', 'b'], 2, {}), /expected 3/);
});

test('every spec file lands in exactly one shard of each project', () => {
    const files = listSpecs();
    const seconds = JSON.parse(readFileSync(SECONDS_FILE, 'utf8'));
    for (const project of ['webkit-ios', 'chromium-android']) {
        const planned = planShards(files, 3, seconds[project] ?? {}).flatMap(shard => shard.files);
        assert.deepEqual([...planned].sort(), files);
    }
});

test('fileFilter matches its own spec file and no other', () => {
    const filter = new RegExp(fileFilter('cloud-move.spec.ts'), 'gi');
    assert.ok(filter.test('/w/apps/web-e2e/src/specs/cloud-move.spec.ts'));
    filter.lastIndex = 0;
    assert.ok(!filter.test('/w/apps/web-e2e/src/specs/chaos/cloud-move-chaos.spec.ts'));
    filter.lastIndex = 0;
    assert.ok(!filter.test('/w/apps/web-e2e/src/specs/sub/cloud-move.spec.ts'));
    filter.lastIndex = 0;
    assert.ok(!filter.test('/w/apps/web-e2e/src/specs/cloud-moveXspec.ts'));
    assert.ok(!fileFilter('a.spec.ts').startsWith('//'));
});

test('recordSeconds sums each file per project, skips visual and load, and writes 0 for a file with no scenario', () => {
    const recorded = recordSeconds(
        [
            {
                scenarios: [
                    scenario({ durationMs: 1400 }),
                    scenario({ durationMs: 1200 }),
                    scenario({ project: 'webkit-ios', durationMs: 4000 }),
                ],
            },
            {
                scenarios: [
                    scenario({ spec: 'chaos/b.spec.ts', durationMs: 2600 }),
                    scenario({ spec: 'visual/v.spec.ts', tags: ['@visual'], durationMs: 9000 }),
                    scenario({ spec: 'chaos/b.spec.ts', tags: ['@load'], durationMs: 9000 }),
                ],
            },
        ],
        ['a.spec.ts', 'chaos/b.spec.ts', 'visual/v.spec.ts']
    );
    assert.deepEqual(recorded, {
        'chromium-android': { 'a.spec.ts': 3, 'chaos/b.spec.ts': 3, 'visual/v.spec.ts': 0 },
        'webkit-ios': { 'a.spec.ts': 4, 'chaos/b.spec.ts': 0, 'visual/v.spec.ts': 0 },
    });
});

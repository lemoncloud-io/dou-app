'use strict';

const fs = require('fs');
const path = require('path');

const pfm = require('../port-family-matrix');

const read = file => fs.readFileSync(path.join(pfm.ROOT, file), 'utf8');

let rows;
let files;
let allowlist;

beforeAll(() => {
    files = pfm.trackedFiles();
    rows = pfm.matrix({ files, read });
    allowlist = pfm.readAllowlist(read(pfm.ALLOWLIST));
});

describe('port × family matrix', () => {
    it('finds a package in every family', () => {
        for (const { family } of pfm.FAMILIES) expect(rows.some(row => row.family === family)).toBe(true);
    });

    it('every package of a family carries a layer and a platform tag', () => {
        expect(rows.filter(row => !row.layer || !row.platforms.length).map(row => row.name)).toEqual([]);
    });

    it('every layer:adapter project sits in a port family', () => {
        expect(pfm.adaptersOutsideFamilies({ files, read })).toEqual([]);
    });

    it('the families are the rows of the Port families table in placement.md, and "none yet" matches a family with no suite', () => {
        const documented = pfm.placementFamilies(read(pfm.PLACEMENT));
        expect(documented.map(row => row.root).sort()).toEqual(pfm.FAMILIES.map(family => family.root).sort());
        for (const row of documented) {
            const family = pfm.FAMILIES.find(item => item.root === row.root);
            expect({ root: row.root, noSuite: row.noSuite }).toEqual({
                root: row.root,
                noSuite: family.suite === null,
            });
        }
    });

    it('every package of a family with a suite has a test that runs it, unless allow-listed', () => {
        expect(pfm.gaps(rows, allowlist).missing).toEqual([]);
    });

    it('every allow-list entry still needs to be there and gives a reason', () => {
        expect(pfm.gaps(rows, allowlist).stale).toEqual([]);
        for (const entry of [...allowlist.families, ...allowlist.packages]) {
            expect(typeof entry.reason === 'string' && entry.reason.length > 20).toBe(true);
        }
    });

    it('the allow-list only shrinks against origin/develop', () => {
        expect(pfm.grown(allowlist, pfm.allowlistAt('origin/develop'))).toEqual([]);
    });
});

describe('port × family matrix rules', () => {
    const project = (dir, name, tags) => [`${dir}/project.json`, JSON.stringify({ name, tags })];
    const repo = entries => {
        const map = new Map(entries);
        return { files: [...map.keys()], read: file => map.get(file) };
    };

    it('flags a store whose test does not run the suite, and passes one that does', () => {
        const fake = repo([
            project('libs/storage/a', '@chatic/storage-a', ['layer:adapter', 'platform:web']),
            [
                'libs/storage/a/src/a.test.ts',
                "import { runKeyValueStoreContract } from '@chatic/storage-compose/testing';",
            ],
            project('libs/storage/b', '@chatic/storage-b', ['layer:adapter', 'platform:web']),
            ['libs/storage/b/src/b.test.ts', "it('works', () => {});"],
        ]);
        expect(pfm.gaps(pfm.matrix(fake), { families: [], packages: [] }).missing).toEqual([
            '@chatic/storage-b (storage, platform:web): no test runs the storage contract suite',
        ]);
    });

    it('counts a suite test elsewhere in the family only when it imports the package', () => {
        const fake = repo([
            project('libs/db/a', '@chatic/db-a', ['layer:adapter', 'platform:any']),
            project('libs/db/b', '@chatic/db-b', ['layer:adapter', 'platform:any']),
            project('libs/db/c', '@chatic/db-c', ['layer:adapter', 'platform:any']),
            ['libs/db/a/src/globalCacheSearch.contract.test.ts', "import { B } from '@chatic/db-b';"],
        ]);
        const byName = Object.fromEntries(pfm.matrix(fake).map(row => [row.name, row.suiteTests.length]));
        expect(byName).toEqual({ '@chatic/db-a': 1, '@chatic/db-b': 1, '@chatic/db-c': 0 });
    });

    it('reports an allow-listed package that runs the suite now, and an unknown one', () => {
        const fake = repo([
            project('libs/host/a', '@chatic/host-a', ['layer:adapter', 'platform:node']),
            ['libs/host/a/src/a.test.ts', 'runHostPortsContract(ports);'],
        ]);
        const { stale } = pfm.gaps(pfm.matrix(fake), {
            families: [],
            packages: [{ name: '@chatic/host-a' }, { name: '@chatic/host-gone' }],
        });
        expect(stale).toHaveLength(2);
    });

    it('reports an adapter outside every family', () => {
        const fake = repo([project('libs/foundation/x', '@chatic/x', ['layer:adapter', 'platform:web'])]);
        expect(pfm.adaptersOutsideFamilies(fake)).toEqual(['@chatic/x']);
    });

    it('reports entries added to the allow-list since the base', () => {
        const base = { families: [{ family: 'push' }], packages: [{ name: '@chatic/a' }] };
        const now = { families: [{ family: 'push' }, { family: 'checkout' }], packages: [{ name: '@chatic/b' }] };
        expect(pfm.grown(now, base)).toEqual(['family checkout', 'package @chatic/b']);
        expect(pfm.grown(now, null)).toEqual([]);
    });
});

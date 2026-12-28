'use strict';

const baseline = require('../ratchet/baseline');
const platformApi = require('../ratchet/platform-api');
const duplication = require('../ratchet/web-desktop-duplication');

describe('platform API ratchet', () => {
    const repo = contents => [Object.keys(contents), file => contents[file]];

    it('counts platform calls once per line and bridge-client imports in app feature code only', () => {
        const [files, read] = repo({
            'apps/web/src/app/features/x/Share.tsx':
                "if (typeof navigator.share === 'function') void navigator.share({ url });\nwindow.open(url);\n",
            'apps/desktop-web/src/app/features/y/useBridge.ts': "import { bridge } from '@chatic/bridge-client';\n",
            'apps/web/src/features/z/copy.ts': 'navigator.clipboard.writeText(x);\n',
            'apps/web/src/app/features/x/Share.test.tsx': 'window.open(url);\n',
            'apps/web/src/app/shell/Copy.tsx': 'navigator.clipboard.writeText(x);\n',
            'libs/runtime/web/src/features/a.ts': 'window.open(url);\n',
        });
        expect(platformApi.countByFile(platformApi.findPlatformAccess(files, read))).toEqual({
            'apps/web/src/app/features/x/Share.tsx': 2,
            'apps/desktop-web/src/app/features/y/useBridge.ts': 1,
            'apps/web/src/features/z/copy.ts': 1,
        });
    });

    it('keeps the tree at or under the committed baseline', () => {
        expect(baseline.compare(platformApi.measure(), baseline.read(platformApi.BASELINE_FILE)).over).toEqual([]);
    });
});

describe('web ↔ desktop-web duplication ratchet', () => {
    const side = name => ({ name, start: 1, end: 10 });

    it('sums only the clones whose two sides sit in the two different apps', () => {
        const report = {
            duplicates: [
                { firstFile: side('apps/web/src/a.ts'), secondFile: side('apps/desktop-web/src/b.ts'), lines: 10 },
                { firstFile: side('apps/desktop-web/src/c.ts'), secondFile: side('apps/web/src/d.ts'), lines: 5 },
                { firstFile: side('apps/web/src/a.ts'), secondFile: side('apps/web/src/e.ts'), lines: 30 },
                { firstFile: side('apps/web/src/a.ts'), secondFile: side('libs/x/src/f.ts'), lines: 40 },
            ],
        };
        expect(duplication.crossPairs(report)).toHaveLength(2);
        expect(duplication.fromReport(report)).toEqual({ [duplication.PAIR]: 15 });
        expect(duplication.fromReport({})).toEqual({ [duplication.PAIR]: 0 });
    });
});

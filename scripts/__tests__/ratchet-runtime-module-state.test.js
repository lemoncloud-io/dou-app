'use strict';

const baseline = require('../ratchet/baseline');
const runtimeModuleState = require('../ratchet/runtime-module-state');

describe('runtime core module state ratchet', () => {
    it('counts top-level let in non-test runtime core code only', () => {
        const contents = {
            'libs/runtime/core/src/api/a.ts': 'let host = null;\nexport let loader;\nconst x = 1;\n',
            'libs/runtime/core/src/api/b.ts': 'function f() {\n    let inner = 1;\n}\n',
            'libs/runtime/core/src/api/a.test.ts': 'let fixture;\n',
            'libs/runtime/core/src/__tests__/c.ts': 'let fixture;\n',
            'libs/runtime/web/src/d.ts': 'let other;\n',
        };
        const hits = runtimeModuleState.findModuleLets(Object.keys(contents), file => contents[file]);
        expect(hits.map(({ file, line }) => `${file}:${line}`)).toEqual([
            'libs/runtime/core/src/api/a.ts:1',
            'libs/runtime/core/src/api/a.ts:2',
        ]);
    });

    it('keeps the tree at or under the committed baseline', () => {
        const allowed = baseline.read(runtimeModuleState.BASELINE_FILE);
        expect(Object.keys(allowed)).toEqual([runtimeModuleState.SCOPE]);
        expect(baseline.compare(runtimeModuleState.measure(), allowed).over).toEqual([]);
    });

    it('names the rule and the ADR in its failure hint', () => {
        expect(runtimeModuleState.HINT.join(' ')).toMatch(/ADR-0454/);
        expect(runtimeModuleState.HINT.join(' ')).toMatch(/RuntimeInstance|host port/);
    });
});

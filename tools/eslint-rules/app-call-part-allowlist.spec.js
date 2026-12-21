'use strict';

const allowlist = require('./app-call-part-allowlist');

const COMMITTED_SIZE = 1;

describe('app call part allow-list', () => {
    it('holds exactly the committed number of entries', () => {
        expect(allowlist).toHaveLength(COMMITTED_SIZE);
    });

    it.each(allowlist)('$file names bare packages and says why', ({ opens, reason }) => {
        expect(opens.length).toBeGreaterThan(0);
        for (const name of opens) {
            expect(name).toMatch(/^@[\w-]+\/[\w-]+$/);
        }
        expect(reason.length).toBeGreaterThan(0);
    });
});

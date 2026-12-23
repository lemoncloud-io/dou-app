'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const load = name => yaml.load(fs.readFileSync(path.join(__dirname, '../../.github/workflows', name), 'utf8'));

const cleanup = load('pr-assets-cleanup.yml');
const ratchet = load('revert-ratchet.yml');
const checkouts = job => job.steps.filter(step => step.uses?.startsWith('actions/checkout'));

describe('workflows that write after a pull request is over', () => {
    it('never use pull_request_target, which GitHub blocks on a public repository', () => {
        for (const workflow of [cleanup, ratchet]) expect(workflow.on).not.toHaveProperty('pull_request_target');
    });

    it('clean up once a day or by hand', () => {
        expect(Object.keys(cleanup.on)).toEqual(['schedule', 'workflow_dispatch']);
        expect(cleanup.on.schedule).toHaveLength(1);
        expect(cleanup.on.schedule[0].cron).toMatch(/^\d+ \d+ \* \* \*$/);
    });

    it('open a ratchet issue on a push to develop, and run only the tests on a pull request', () => {
        expect(ratchet.on.push).toEqual({ branches: ['develop'] });
        expect(ratchet.jobs.ratchet.if).toBe("github.event_name == 'push'");
        expect(ratchet.jobs.test.if).toBe("github.event_name == 'pull_request'");
        expect(ratchet.jobs.test.permissions).toEqual({ contents: 'read' });
    });

    it('give each writing job only the permissions it needs', () => {
        for (const workflow of [cleanup, ratchet]) expect(workflow.permissions).toEqual({});
        expect(cleanup.jobs.cleanup.permissions).toEqual({ contents: 'write', 'pull-requests': 'read' });
        expect(ratchet.jobs.ratchet.permissions).toEqual({
            contents: 'read',
            'pull-requests': 'read',
            issues: 'write',
        });
    });

    it('run only code from develop with a token that can write', () => {
        for (const job of [cleanup.jobs.cleanup, ratchet.jobs.ratchet]) {
            expect(checkouts(job).map(step => step.with.ref)).toEqual(['develop']);
        }
    });
});

import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { STAGE_FILE, claimStage, defaultProfile, resolveProfile } from './profile';

describe('profiles', () => {
    let root: string;
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'dou-profile-'));
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('defaults to one folder per stage', () => {
        expect(defaultProfile('prod')).toBe(join(homedir(), '.dou', 'prod'));
        expect(resolveProfile(undefined, 'dev')).toBe(join(homedir(), '.dou', 'dev'));
        expect(resolveProfile('/tmp/x', 'dev')).toBe('/tmp/x');
    });

    it('records the stage on first use and creates the folder private', () => {
        const profile = join(root, 'p');
        claimStage(profile, 'dev');
        expect(readFileSync(join(profile, STAGE_FILE), 'utf8')).toBe('dev\n');
        if (process.platform !== 'win32') expect(statSync(profile).mode & 0o777).toBe(0o700);
        expect(() => claimStage(profile, 'dev')).not.toThrow();
    });

    it('refuses a profile of the other stage', () => {
        const profile = join(root, 'p');
        claimStage(profile, 'prod');
        expect(() => claimStage(profile, 'dev')).toThrow('is a prod profile; run it without --dev');
        claimStage(join(root, 'q'), 'dev');
        expect(() => claimStage(join(root, 'q'), 'prod')).toThrow('is a dev profile; add --dev');
    });
});

import { shellError } from './shellLink';

describe('shellError', () => {
    it('reads the code and area from -32010 error data and adds the permission hint', () => {
        const error = shellError({
            message: 'not_allowed: the agent may not change net',
            data: { code: 'not_allowed', message: 'the agent may not change net', area: 'net' },
        });
        expect(error.code).toBe('not_allowed');
        expect(error.message).toMatch(/^the agent may not change net \(area: net\)\. The person allows areas/);
    });

    it('reads a leading known code from a plain -32000 message', () => {
        const shot = shellError({ message: 'not_allowed: the agent may not read shot' });
        expect(shot.code).toBe('not_allowed');
        expect(shot.message).toMatch(/^the agent may not read shot\. The person allows areas/);
        const key = shellError({ message: 'unknown_key: no key foo' });
        expect([key.code, key.message]).toEqual(['unknown_key', 'no key foo.']);
        expect(shellError({ message: 'bad_value: zoom 10' }).code).toBe('bad_value');
    });

    it('adds the permission hint only to a refusal about an area', () => {
        const starting = shellError({
            message: 'not_allowed: this profile started DoU Studio and closes only when Studio quits',
        });
        expect([starting.code, starting.message]).toEqual([
            'not_allowed',
            'this profile started DoU Studio and closes only when Studio quits.',
        ]);
        const hosted = shellError({ message: 'not_hosted: DoU Studio does not host this profile' });
        expect([hosted.code, hosted.message]).toEqual(['not_hosted', 'DoU Studio does not host this profile.']);
        const moved = shellError({ message: 'screen_changed: the screen changed since rev 3; it is rev 4 now.' });
        expect(moved.code).toBe('screen_changed');
    });

    it('maps unavailable and failed to Studio codes with fixed texts', () => {
        const notReady = shellError({ message: 'unavailable: Studio is not ready' });
        expect(notReady.code).toBe('studio_not_ready');
        const failed = shellError({ message: 'failed: write /Users/someone/profile/studio.json: denied' });
        expect(failed.code).toBe('studio_failed');
        expect(failed.message).not.toContain('/Users');
        expect(shellError({ data: { code: 'failed', message: '/tmp/x' } }).message).not.toContain('/tmp');
    });

    it('keeps any other error as shell_error with its message', () => {
        const other = shellError({ message: 'weird: something' });
        expect([other.code, other.message]).toEqual(['shell_error', 'weird: something']);
        expect(shellError({}).code).toBe('shell_error');
    });
});

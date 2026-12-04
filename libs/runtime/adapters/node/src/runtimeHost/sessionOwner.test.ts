import { isSessionOwner, readEngineSessionOwner, sessionOwnerChangeRefusal } from './sessionOwner';

describe('the engine session owner', () => {
    it('is always the native side, now and after a restart', () => {
        expect(readEngineSessionOwner()).toEqual({ current: 'native', next: 'native' });
    });

    it('refuses every change with NOT_ALLOWED and names what was asked', () => {
        expect(sessionOwnerChangeRefusal('web')).toEqual({
            code: 'NOT_ALLOWED',
            message: 'The engine holds the session; the page cannot hand it to web.',
        });
        expect(sessionOwnerChangeRefusal(null).message).toContain('to null');
    });

    it('knows only the two owner names', () => {
        expect(isSessionOwner('web')).toBe(true);
        expect(isSessionOwner('native')).toBe(true);
        expect(isSessionOwner('engine')).toBe(false);
        expect(isSessionOwner(undefined)).toBe(false);
    });
});

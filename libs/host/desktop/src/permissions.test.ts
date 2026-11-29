import { bindPermissionRequests, grantsPermission, type PermissionRequestSession } from './permissions';

const REMOTE = 'https://desktop.chatic.io';

const isTrustedUrl = (url: string | undefined): boolean => {
    if (!url) return false;
    try {
        return new URL(url).origin === REMOTE;
    } catch {
        return false;
    }
};

describe('grantsPermission', () => {
    it('grants fullscreen to the app page, so a video fullscreen button works', () => {
        expect(grantsPermission('fullscreen', `${REMOTE}/chat/c1`, isTrustedUrl)).toBe(true);
    });

    it('denies fullscreen to a page from another origin', () => {
        expect(grantsPermission('fullscreen', 'https://evil.example.com/', isTrustedUrl)).toBe(false);
        expect(grantsPermission('fullscreen', undefined, isTrustedUrl)).toBe(false);
    });

    it('grants notifications and clipboard writes', () => {
        expect(grantsPermission('notifications', `${REMOTE}/`, isTrustedUrl)).toBe(true);
        expect(grantsPermission('clipboard-sanitized-write', `${REMOTE}/`, isTrustedUrl)).toBe(true);
    });

    it('denies what the app does not use, even to the app page', () => {
        expect(grantsPermission('media', `${REMOTE}/`, isTrustedUrl)).toBe(false);
        expect(grantsPermission('geolocation', `${REMOTE}/`, isTrustedUrl)).toBe(false);
    });
});

describe('bindPermissionRequests', () => {
    const bind = () => {
        const setPermissionRequestHandler = jest.fn();
        const session: PermissionRequestSession = { setPermissionRequestHandler };
        bindPermissionRequests(session, isTrustedUrl);
        const [handler] = setPermissionRequestHandler.mock.calls[0];
        return (permission: string, requestingUrl?: string): boolean => {
            const callback = jest.fn();
            handler({}, permission, callback, { requestingUrl });
            return callback.mock.calls[0][0];
        };
    };

    it('answers each request with the decision for its requesting page', () => {
        const ask = bind();
        expect(ask('fullscreen', `${REMOTE}/`)).toBe(true);
        expect(ask('fullscreen', 'https://evil.example.com/')).toBe(false);
        expect(ask('notifications')).toBe(true);
        expect(ask('media', `${REMOTE}/`)).toBe(false);
    });
});

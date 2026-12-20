import {
    DELEGATE_REFUSAL_RETRY_MS,
    delegateRefusedUntil,
    isCloudRefusal,
    isDelegateRefused,
    withDelegateRefusal,
} from './delegateRefusals';

const mockRefusals = new Map<string, { relayUserId: string; at: number }>();
const mockRelayUser: { current: string | null } = { current: 'account-1' };

jest.mock('@chatic/session/store/stores', () => ({
    cloudStore: {
        getDelegateRefusal: (cloudId: string) => mockRefusals.get(cloudId) ?? null,
        setDelegateRefusal: (cloudId: string, refusal: { relayUserId: string; at: number }) =>
            mockRefusals.set(cloudId, refusal),
        dropDelegateRefusal: (cloudId: string) => mockRefusals.delete(cloudId),
    },
}));

jest.mock('@chatic/session/store', () => ({
    getUidInCloud: () => mockRelayUser.current,
}));

const failure = (status: number, data: string) =>
    Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });
const noPermission = () =>
    failure(403, '403 FORBIDDEN - user[1000036] has no permission on cloud[c1] @doPostDelegateCloud(users/0)');

describe('isCloudRefusal', () => {
    it.each([
        ['no permission on the cloud', noPermission()],
        ['a cloud the pairing did not approve', failure(403, '403 NOT ALLOWED - cloud[c1] is not approved @x')],
        ['a cloud no longer available', failure(403, '403 NOT ALLOWED - cloud[c1] is not available @x')],
        ['a revoked pairing', failure(403, '403 NOT ALLOWED - pairing revoked @doPostDelegateCloud(users/0)')],
        ['a banned approver', failure(403, '403 NOT ALLOWED - approver banned @doPostDelegateCloud(users/0)')],
        ['a deleted cloud', failure(404, '404 NOT FOUND - cloud[c1] not found @doPostDelegateCloud(users/0)')],
        ['a member who left the cloud', failure(403, '403 FORBIDDEN - member leaved @doPostDelegateCloud(users/0)')],
        ['a member the owner removed', failure(403, '403 FORBIDDEN - member banned @doPostDelegateCloud(users/0)')],
    ])('counts %s', (_label, error) => {
        expect(isCloudRefusal(error)).toBe(true);
    });

    it.each([
        ['a revoked relay session', failure(403, '403 NOT ALLOWED - session revoked @doPostDelegateCloud(users/0)')],
        ['a relay user the server cannot find', failure(403, '403 FORBIDDEN - user not found - doPostDelegateCloud')],
        ['an auth the user does not own', failure(403, '403 FORBIDDEN - auth[a1] is not owned by user[u1] - x')],
        ['a lapsed credential', failure(403, 'The security token included in the request is expired')],
        ['an unauthorised call', failure(401, '401 UNAUTHORIZED')],
        ['a server error', failure(500, '500 INTERNAL - cloud[c1] is not available')],
        ['a dropped link', new Error('Network Error')],
    ])('does not count %s, which says nothing about the cloud', (_label, error) => {
        expect(isCloudRefusal(error)).toBe(false);
    });
});

describe('delegateRefusals', () => {
    beforeEach(() => {
        mockRefusals.clear();
        mockRelayUser.current = 'account-1';
    });

    it('records a cloud refusal for the relay user that asked, and still throws it', async () => {
        await expect(withDelegateRefusal('cloud-1', () => Promise.reject(noPermission()))).rejects.toThrow('403');

        expect(mockRefusals.get('cloud-1')?.relayUserId).toBe('account-1');
        expect(isDelegateRefused('cloud-1')).toBe(true);
    });

    it('does not record a 403 about the session', async () => {
        const revoked = failure(403, '403 NOT ALLOWED - session revoked @doPostDelegateCloud(users/0)');

        await expect(withDelegateRefusal('cloud-1', () => Promise.reject(revoked))).rejects.toThrow();

        expect(mockRefusals.size).toBe(0);
    });

    it('does not record a refusal with no relay session to own it', async () => {
        mockRelayUser.current = null;

        await expect(withDelegateRefusal('cloud-1', () => Promise.reject(noPermission()))).rejects.toThrow();

        expect(mockRefusals.size).toBe(0);
    });

    it('forgets the refusal once the relay delegates the cloud again', async () => {
        mockRefusals.set('cloud-1', { relayUserId: 'account-1', at: Date.now() });

        await expect(withDelegateRefusal('cloud-1', () => Promise.resolve('ok'))).resolves.toBe('ok');

        expect(isDelegateRefused('cloud-1')).toBe(false);
    });

    it('answers for the relay user it was recorded for, and drops it for another', () => {
        mockRefusals.set('cloud-1', { relayUserId: 'guest-1', at: Date.now() });

        expect(isDelegateRefused('cloud-1')).toBe(false);
        expect(mockRefusals.has('cloud-1')).toBe(false);
    });

    it('holds until the retry window ends, says when, and drops the record after', () => {
        const at = 1_000_000;
        mockRefusals.set('cloud-1', { relayUserId: 'account-1', at });

        expect(delegateRefusedUntil('cloud-1', at + DELEGATE_REFUSAL_RETRY_MS - 1)).toBe(
            at + DELEGATE_REFUSAL_RETRY_MS
        );
        expect(delegateRefusedUntil('cloud-1', at + DELEGATE_REFUSAL_RETRY_MS)).toBeNull();
        expect(mockRefusals.has('cloud-1')).toBe(false);
    });

    it('drops a record from the future, so a clock set back cannot stretch the hold', () => {
        const at = 1_000_000;
        mockRefusals.set('cloud-1', { relayUserId: 'account-1', at });

        expect(isDelegateRefused('cloud-1', at - 1)).toBe(false);
        expect(mockRefusals.has('cloud-1')).toBe(false);
    });
});

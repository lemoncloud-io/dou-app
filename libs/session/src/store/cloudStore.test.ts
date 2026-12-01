import { cloudStore } from './cloudStore';

jest.mock('./signal', () => ({
    sessionSignal: { emit: jest.fn(), batch: (run: () => void) => run(), subscribe: () => () => undefined },
}));

const mockCells = new Map<string, string>();
const mockSets: string[] = [];
jest.mock('./ports', () => {
    const port = {
        get: (key: string) => mockCells.get(key) ?? null,
        set: (key: string, value: string) => {
            mockSets.push(key);
            mockCells.set(key, value);
        },
        remove: (key: string) => {
            mockCells.delete(key);
        },
    };
    return { secretPort: port, plainPort: port };
});

const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();

const identityJwt = (label: string, expiresInMs: number) => {
    const payload = Buffer.from(JSON.stringify({ label, exp: Math.floor((Date.now() + expiresInMs) / 1000) }))
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    return `header.${payload}.signature`;
};

const tokens = (identityToken: string, expiresInMs = 60 * 60_000) =>
    ({
        delegationToken: { cloudId: 'x', delegationToken: 'd', backend: 'https://b', wss: 'wss://w' },
        cloudToken: { Token: { identityToken, credential: { Expiration: inMs(expiresInMs) } } },
    }) as never;

beforeEach(() => {
    mockCells.clear();
    mockSets.length = 0;
});

describe('cloudStore — the token cache, peeked vs. served', () => {
    it('peekCachedCloudTokens returns an entry the margin-checked read would drop, and drops nothing', () => {
        const nearlyOut = identityJwt('nearly-out', 30_000);
        cloudStore.setCachedCloudTokens('cloud-1', tokens(nearlyOut, 30_000));

        expect(cloudStore.peekCachedCloudTokens('cloud-1')?.cloudToken.Token?.identityToken).toBe(nearlyOut);
        expect(cloudStore.getCachedCloudTokens('cloud-1')).toBeNull();
        expect(cloudStore.peekCachedCloudTokens('cloud-1')).toBeNull();
    });

    it('serves an entry with no credential while its identity token has time left — the shape cloud servers send', () => {
        const fresh = identityJwt('fresh', 30 * 24 * 3_600_000);
        cloudStore.setCachedCloudTokens('cloud-1', {
            delegationToken: { cloudId: 'cloud-1', delegationToken: '', backend: 'https://b', wss: 'wss://w' },
            cloudToken: { Token: { identityToken: fresh } },
        } as never);

        expect(cloudStore.getCachedCloudTokens('cloud-1')?.cloudToken.Token?.identityToken).toBe(fresh);
    });

    it('serves an entry whose credential lapsed while its identity token is still good — the credential is not the clock', () => {
        const fresh = identityJwt('fresh', 24 * 3_600_000);
        cloudStore.setCachedCloudTokens('cloud-1', tokens(fresh, -60_000));

        expect(cloudStore.getCachedCloudTokens('cloud-1')?.cloudToken.Token?.identityToken).toBe(fresh);
    });

    it('serves an entry whose identity token cannot be read — there is no clock to refuse it by', () => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens('not-a-jwt', -60_000));

        expect(cloudStore.getCachedCloudTokens('cloud-1')?.cloudToken.Token?.identityToken).toBe('not-a-jwt');
    });

    it('drops an entry whose identity token has run out', () => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens(identityJwt('spent', -60_000)));

        expect(cloudStore.getCachedCloudTokens('cloud-1')).toBeNull();
        expect(cloudStore.peekCachedCloudTokens('cloud-1')).toBeNull();
    });

    it('peekCachedCloudTokens is null for a cloud that was never cached', () => {
        expect(cloudStore.peekCachedCloudTokens('cloud-9')).toBeNull();
    });

    it('dropCachedCloudTokens forgets one cloud and leaves the others', () => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens('one'));
        cloudStore.setCachedCloudTokens('cloud-2', tokens('two'));

        cloudStore.dropCachedCloudTokens('cloud-1');

        expect(cloudStore.peekCachedCloudTokens('cloud-1')).toBeNull();
        expect(cloudStore.peekCachedCloudTokens('cloud-2')?.cloudToken.Token?.identityToken).toBe('two');
    });

    it('dropCachedCloudTokens on an unknown cloud is a no-op', () => {
        cloudStore.setCachedCloudTokens('cloud-2', tokens('two'));

        cloudStore.dropCachedCloudTokens('cloud-1');

        expect(cloudStore.peekCachedCloudTokens('cloud-2')).not.toBeNull();
    });
});

describe('cloudStore.getCloudTokenOf', () => {
    it('answers the committed cloud from the store’s own token, not the cache', () => {
        cloudStore.saveDelegationToken({ cloudId: 'cloud-1' } as never);
        cloudStore.saveCloudToken({ Token: { identityToken: 'store-copy' } } as never);
        cloudStore.setCachedCloudTokens('cloud-1', tokens('cache-copy'));

        expect(cloudStore.getCloudTokenOf('cloud-1')?.Token?.identityToken).toBe('store-copy');
    });

    it('answers any other cloud from the cache, margin-blind', () => {
        cloudStore.saveDelegationToken({ cloudId: 'cloud-1' } as never);
        cloudStore.setCachedCloudTokens('cloud-2', tokens('cache-copy', 30_000));

        expect(cloudStore.getCloudTokenOf('cloud-2')?.Token?.identityToken).toBe('cache-copy');
    });

    it('is null for a cloud that is neither committed nor cached', () => {
        expect(cloudStore.getCloudTokenOf('cloud-3')).toBeNull();
    });

    it('with no committed cloud, every cloud is answered from the cache', () => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens('cache-copy'));

        expect(cloudStore.getCloudTokenOf('cloud-1')?.Token?.identityToken).toBe('cache-copy');
    });
});

describe('cloudStore — cloud identities', () => {
    it('records and reads a uid per cloud', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        cloudStore.setCloudIdentity('cloud-2', { uid: 'u2' });

        expect(cloudStore.getCloudIdentity('cloud-1')).toEqual({ uid: 'u1' });
        expect(cloudStore.getCloudIdentities()).toEqual({ 'cloud-1': { uid: 'u1' }, 'cloud-2': { uid: 'u2' } });
    });

    it('is null for a cloud never entered', () => {
        expect(cloudStore.getCloudIdentity('cloud-9')).toBeNull();
        expect(cloudStore.getCloudIdentities()).toEqual({});
    });

    it('survives clearSession — leaving a cloud is not a change of account', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });

        cloudStore.clearSession();

        expect(cloudStore.getCloudIdentity('cloud-1')).toEqual({ uid: 'u1' });
    });

    it('dropCloudIdentity forgets one cloud and keeps the others', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        cloudStore.setCloudIdentity('cloud-2', { uid: 'u2' });

        cloudStore.dropCloudIdentity('cloud-1');

        expect(cloudStore.getCloudIdentities()).toEqual({ 'cloud-2': { uid: 'u2' } });
    });

    it('dropCloudIdentity writes nothing for a cloud it never recorded', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        const writesBefore = mockSets.length;

        cloudStore.dropCloudIdentity('cloud-9');

        expect(mockSets.length).toBe(writesBefore);
    });

    it('clearCloudIdentities forgets every cloud', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });

        cloudStore.clearCloudIdentities();

        expect(cloudStore.getCloudIdentities()).toEqual({});
    });

    it('does not rewrite storage for the same uid — every writeback records, most change nothing', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        const writesBefore = mockSets.length;

        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });

        expect(mockSets.length).toBe(writesBefore);
    });
});

describe("cloudStore — leaving the committed cloud keeps every cloud's cached tokens", () => {
    it('clearSession leaves the per-cloud cache in place', () => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens('one'));
        cloudStore.setCachedCloudTokens('cloud-2', tokens('two'));

        cloudStore.clearSession();

        expect(cloudStore.peekCachedCloudTokens('cloud-1')?.cloudToken.Token?.identityToken).toBe('one');
        expect(cloudStore.peekCachedCloudTokens('cloud-2')?.cloudToken.Token?.identityToken).toBe('two');
    });

    it('clearCachedCloudTokens forgets every cloud', () => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens('one'));
        cloudStore.setCachedCloudTokens('cloud-2', tokens('two'));

        cloudStore.clearCachedCloudTokens();

        expect(cloudStore.peekCachedCloudTokens('cloud-1')).toBeNull();
        expect(cloudStore.peekCachedCloudTokens('cloud-2')).toBeNull();
    });
});

describe('cloudStore — recently entered clouds', () => {
    it('is empty before any cloud is entered', () => {
        expect(cloudStore.getRecentClouds()).toEqual([]);
    });

    it('puts the latest cloud first and moves a re-entered one to the front', () => {
        cloudStore.recordCloudUse('cloud-1');
        cloudStore.recordCloudUse('cloud-2');
        cloudStore.recordCloudUse('cloud-1');

        expect(cloudStore.getRecentClouds()).toEqual(['cloud-1', 'cloud-2']);
    });

    it('does not rewrite storage when the cloud is already the most recent', () => {
        cloudStore.recordCloudUse('cloud-1');
        const writesBefore = mockSets.length;

        cloudStore.recordCloudUse('cloud-1');

        expect(mockSets.length).toBe(writesBefore);
    });

    it('keeps at most 20 clouds, dropping the oldest', () => {
        for (let i = 0; i < 25; i += 1) cloudStore.recordCloudUse(`cloud-${i}`);

        const recent = cloudStore.getRecentClouds();
        expect(recent).toHaveLength(20);
        expect(recent[0]).toBe('cloud-24');
        expect(recent).not.toContain('cloud-4');
    });

    it('survives clearSession and goes with clearRecentClouds', () => {
        cloudStore.recordCloudUse('cloud-1');

        cloudStore.clearSession();
        expect(cloudStore.getRecentClouds()).toEqual(['cloud-1']);

        cloudStore.clearRecentClouds();
        expect(cloudStore.getRecentClouds()).toEqual([]);
    });

    it('hands out a copy, so a caller cannot corrupt the stored list', () => {
        cloudStore.recordCloudUse('cloud-1');

        cloudStore.getRecentClouds().push('cloud-x');

        expect(cloudStore.getRecentClouds()).toEqual(['cloud-1']);
    });
});

describe('cloudStore — reclaim records', () => {
    it('is null for a cloud never reclaimed', () => {
        expect(cloudStore.getReclaimedFor('cloud-1')).toBeNull();
    });

    it('records the relay user per cloud, and the latest one wins', () => {
        cloudStore.setReclaimedFor('cloud-1', 'guest-1');
        cloudStore.setReclaimedFor('cloud-2', 'account-1');
        cloudStore.setReclaimedFor('cloud-1', 'account-1');

        expect(cloudStore.getReclaimedFor('cloud-1')).toBe('account-1');
        expect(cloudStore.getReclaimedFor('cloud-2')).toBe('account-1');
    });

    it('survives clearSession and goes with clearReclaimedClouds', () => {
        cloudStore.setReclaimedFor('cloud-1', 'account-1');

        cloudStore.clearSession();
        expect(cloudStore.getReclaimedFor('cloud-1')).toBe('account-1');

        cloudStore.clearReclaimedClouds();
        expect(cloudStore.getReclaimedFor('cloud-1')).toBeNull();
    });

    it('does not rewrite storage for the same relay user', () => {
        cloudStore.setReclaimedFor('cloud-1', 'account-1');
        const writesBefore = mockSets.length;

        cloudStore.setReclaimedFor('cloud-1', 'account-1');

        expect(mockSets.length).toBe(writesBefore);
    });
});

describe('cloudStore — delegate refusals', () => {
    it('is null for a cloud never refused', () => {
        expect(cloudStore.getDelegateRefusal('cloud-1')).toBeNull();
    });

    it('records the refusal per cloud, and the latest one wins', () => {
        cloudStore.setDelegateRefusal('cloud-1', { relayUserId: 'guest-1', at: 1 });
        cloudStore.setDelegateRefusal('cloud-2', { relayUserId: 'account-1', at: 2 });
        cloudStore.setDelegateRefusal('cloud-1', { relayUserId: 'account-1', at: 3 });

        expect(cloudStore.getDelegateRefusal('cloud-1')).toEqual({ relayUserId: 'account-1', at: 3 });
        expect(cloudStore.getDelegateRefusal('cloud-2')).toEqual({ relayUserId: 'account-1', at: 2 });
    });

    it('drops one cloud and keeps the others', () => {
        cloudStore.setDelegateRefusal('cloud-1', { relayUserId: 'account-1', at: 1 });
        cloudStore.setDelegateRefusal('cloud-2', { relayUserId: 'account-1', at: 1 });

        cloudStore.dropDelegateRefusal('cloud-1');

        expect(cloudStore.getDelegateRefusal('cloud-1')).toBeNull();
        expect(cloudStore.getDelegateRefusal('cloud-2')).not.toBeNull();
    });

    it('does not write storage to drop a cloud it never recorded', () => {
        const writesBefore = mockSets.length;

        cloudStore.dropDelegateRefusal('cloud-1');

        expect(mockSets.length).toBe(writesBefore);
    });

    it('survives clearSession and goes with clearDelegateRefusals', () => {
        cloudStore.setDelegateRefusal('cloud-1', { relayUserId: 'account-1', at: 1 });

        cloudStore.clearSession();
        expect(cloudStore.getDelegateRefusal('cloud-1')).not.toBeNull();

        cloudStore.clearDelegateRefusals();
        expect(cloudStore.getDelegateRefusal('cloud-1')).toBeNull();
    });
});

describe('cloudStore.subscribeUidSources — the writes that move a uid without a session signal', () => {
    it.each([
        ['caching tokens for a cloud', () => cloudStore.setCachedCloudTokens('cloud-1', tokens('t'))],
        ['dropping them', () => cloudStore.dropCachedCloudTokens('cloud-1')],
        ['clearing the cache', () => cloudStore.clearCachedCloudTokens()],
        ['recording an identity', () => cloudStore.setCloudIdentity('cloud-2', { uid: 'u2' })],
        ['dropping one', () => cloudStore.dropCloudIdentity('cloud-1')],
        ['clearing them', () => cloudStore.clearCloudIdentities()],
    ])('tells its listeners on %s', (_label, write) => {
        cloudStore.setCachedCloudTokens('cloud-1', tokens('t'));
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        const listener = jest.fn();
        const stop = cloudStore.subscribeUidSources(listener);

        write();
        stop();

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('stays quiet for a write that changes nothing', () => {
        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        const listener = jest.fn();
        const stop = cloudStore.subscribeUidSources(listener);

        cloudStore.setCloudIdentity('cloud-1', { uid: 'u1' });
        cloudStore.dropCloudIdentity('nowhere');
        cloudStore.dropCachedCloudTokens('nowhere');
        stop();

        expect(listener).not.toHaveBeenCalled();
    });

    it('stops telling a listener once it unsubscribes', () => {
        const listener = jest.fn();
        cloudStore.subscribeUidSources(listener)();

        cloudStore.setCloudIdentity('cloud-3', { uid: 'u3' });

        expect(listener).not.toHaveBeenCalled();
    });
});

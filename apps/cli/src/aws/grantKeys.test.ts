import { AgentToolError } from '@chatic/agent-tools';

import { KEY_SECONDS, REFRESH_BEFORE_MS, createGrantKeys, grantErrorCode, grantToolError } from './grantKeys';
import { SealError } from './seal';
import { SEAL_VECTOR, fakeGrantRelay, httpError } from './testing/sealVector';

const setup = (options: Parameters<typeof fakeGrantRelay>[0] extends infer O ? Partial<O> : never = {}) => {
    let clock = 1_800_000_000_000;
    const now = () => clock;
    const relay = fakeGrantRelay({ now, ...options });
    const keys = createGrantKeys({ receive: relay.receive, now });
    return {
        relay,
        keys,
        advance(ms: number) {
            clock += ms;
        },
    };
};

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
    try {
        await promise;
    } catch (error) {
        if (error instanceof AgentToolError) return error.code;
        throw error;
    }
    throw new Error('expected a tool error');
};

describe('createGrantKeys', () => {
    it('receives a sealed key for an hour with a fresh public key, opens it and keeps it', async () => {
        const { relay, keys } = setup({ apps: [{ app: 'my-shop', perms: ['read', 'edit'] }], canCreateApps: true });
        const key = await keys.get('1000001', 'g1');
        expect(key).toMatchObject({
            ...SEAL_VECTOR.plain,
            cloudId: '1000001',
            grantId: 'g1',
            region: 'ap-northeast-2',
            canCreateApps: true,
            apps: [{ app: 'my-shop', perms: ['read', 'edit'] }],
        });
        expect(relay.calls).toEqual([
            { cloudId: '1000001', grantId: 'g1', seconds: KEY_SECONDS, jwkKeys: ['crv', 'kty', 'x', 'y'] },
        ]);
    });

    it('reads a missing canCreateApps and apps as false and empty', async () => {
        const key = await setup().keys.get('1000001', 'g1');
        expect(key.canCreateApps).toBe(false);
        expect(key.apps).toEqual([]);
    });

    it('keeps the key while five minutes or more are left, then receives a new one', async () => {
        const { relay, keys, advance } = setup();
        await keys.get('1000001', 'g1');
        advance(3600_000 - REFRESH_BEFORE_MS);
        await keys.get('1000001', 'g1');
        expect(relay.calls).toHaveLength(1);
        advance(1);
        await keys.get('1000001', 'g1');
        expect(relay.calls).toHaveLength(2);
    });

    it('joins two questions for the same cloud into one request', async () => {
        const { relay, keys } = setup();
        const release = relay.hold();
        const both = Promise.all([keys.get('1000001', 'g1'), keys.get('1000001', 'g1')]);
        release();
        const [first, second] = await both;
        expect(first).toBe(second);
        expect(relay.calls).toHaveLength(1);
    });

    it('drops the kept key and receives again when the key record changes', async () => {
        const { relay, keys } = setup();
        await keys.get('1000001', 'g1');
        const other = await keys.get('1000001', 'g2');
        expect(other.grantId).toBe('g2');
        expect(relay.calls.map(call => call.grantId)).toEqual(['g1', 'g2']);
    });

    it('hands back the kept key on 429 while it still lives, and fails once it is gone', async () => {
        const { relay, keys, advance } = setup();
        const first = await keys.get('1000001', 'g1');
        advance(3600_000 - 60_000);
        relay.fail(httpError(429, 'grant rate limited'));
        expect(await keys.get('1000001', 'g1')).toBe(first);
        advance(60_000);
        expect(await codeOf(keys.get('1000001', 'g1'))).toBe('rate_limited');
    });

    it('does not hand back the kept key when the record was revoked', async () => {
        const { relay, keys, advance } = setup();
        await keys.get('1000001', 'g1');
        advance(3600_000 - 60_000);
        relay.fail(httpError(403, 'grant revoked'));
        expect(await codeOf(keys.get('1000001', 'g1'))).toBe('grant_ended');
    });

    it('refuses an answer for another key record', async () => {
        const keys = createGrantKeys({
            receive: async () => ({ grant$: { id: 'other', kind: 'session' }, region: 'x', expiresAt: 1, sealed$: {} }),
        });
        expect(await codeOf(keys.get('1000001', 'g1'))).toBe('seal_failed');
    });
});

describe('grantErrorCode', () => {
    it.each([
        [httpError(401, 'unauthorized'), 'signed_out'],
        [httpError(403, 'grant disabled'), 'grant_disabled'],
        [httpError(403, 'grant revoked'), 'grant_ended'],
        [httpError(403, 'grant expired'), 'grant_ended'],
        [httpError(404, 'grant'), 'no_grant'],
        [httpError(404, 'not found'), 'http_404'],
        [httpError(403, 'not member of cloud'), 'http_403'],
        [httpError(429, 'grant rate limited'), 'rate_limited'],
        [httpError(502, 'sts failed'), 'aws_failed'],
        [httpError(400, '@seal$'), 'bad_params'],
        [new SealError(), 'seal_failed'],
        [new Error('boom'), 'engine_error'],
    ])('maps %s to %s', (error, code) => {
        expect(grantErrorCode(error)).toBe(code);
    });

    it('reads the message from a response body too', () => {
        expect(grantErrorCode({ response: { status: 403, data: { message: 'grant disabled' } } })).toBe(
            'grant_disabled'
        );
    });

    it('turns known codes into the fixed sentence, not the server text', () => {
        expect(grantToolError(httpError(429, 'grant rate limited body')).message).toBe(
            'Too many key requests. Try again later.'
        );
    });
});

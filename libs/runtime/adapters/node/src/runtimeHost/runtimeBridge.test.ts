import type { RuntimeEngine } from '@chatic/runtime/engine';
import { RUNTIME_CONTRACTS } from '@chatic/runtime/remote';

import { createNodeRuntimeBridge, isRuntimeBridgeRequest } from './runtimeBridge';

const engine = {
    session: {
        snapshot: () => ({ auth: { isAuthenticated: true }, context: {} }),
        subscribe: () => () => undefined,
        onLogout: () => () => undefined,
    },
    connection: { slotStatuses: () => ['relay:verified'] },
} as unknown as RuntimeEngine;

const bridgeOver = (start: () => Promise<RuntimeEngine>) =>
    createNodeRuntimeBridge({ host: { start }, send: { event: jest.fn(), sessionChanged: jest.fn() } });

describe('createNodeRuntimeBridge', () => {
    it('answers a hello as the native owner with the engine session', async () => {
        const bridge = bridgeOver(() => Promise.resolve(engine));
        const answer = await bridge.answer('RuntimeHello', { contracts: [...RUNTIME_CONTRACTS] });
        expect(answer).toMatchObject({
            type: 'OnRuntimeHello',
            success: true,
            data: { sessionOwner: 'native', contract: RUNTIME_CONTRACTS[0], seq: 0 },
        });
    });

    it('answers a call through the engine after the hello', async () => {
        const bridge = bridgeOver(() => Promise.resolve(engine));
        await bridge.answer('RuntimeHello', { contracts: [...RUNTIME_CONTRACTS] });
        const answer = await bridge.answer('RuntimeCall', { target: 'connection', method: 'slotStatuses', args: [] });
        expect(answer).toEqual({ type: 'OnRuntimeCall', success: true, data: { value: ['relay:verified'] } });
    });

    it('fails a call before the hello the way the phone does', async () => {
        const bridge = bridgeOver(() => Promise.resolve(engine));
        const answer = await bridge.answer('RuntimeCall', { target: 'connection', method: 'slotStatuses', args: [] });
        expect(answer).toMatchObject({ type: 'OnRuntimeCall', success: false, error: { code: 'RUNTIME_NOT_STARTED' } });
    });

    it('says the engine owns the session and refuses to hand it over', async () => {
        const bridge = bridgeOver(() => Promise.resolve(engine));
        expect(await bridge.answer('FetchSessionOwner', {})).toEqual({
            type: 'OnFetchSessionOwner',
            success: true,
            data: { current: 'native', next: 'native' },
        });
        expect(await bridge.answer('SetSessionOwner', { owner: 'web' })).toMatchObject({
            type: 'OnSetSessionOwner',
            success: false,
            error: { code: 'NOT_ALLOWED' },
        });
        expect(await bridge.answer('SetDefaultSessionOwner', { owner: null })).toMatchObject({
            type: 'OnSetDefaultSessionOwner',
            success: false,
            error: { code: 'NOT_ALLOWED' },
        });
    });

    it('answers nothing for a request it does not carry', async () => {
        const bridge = bridgeOver(() => Promise.resolve(engine));
        expect(await bridge.answer('StorageGet', {})).toBeNull();
        expect(isRuntimeBridgeRequest('RuntimeCall')).toBe(true);
        expect(isRuntimeBridgeRequest('OAuthLogout')).toBe(false);
    });
});

import type { RuntimeEngine } from '@chatic/runtime/engine';
import { RUNTIME_CONTRACTS, createNodeRuntimeHost } from '@chatic/runtime-node';

import { RUNTIME_HELD, RUNTIME_METHOD, RUNTIME_PUSH, runtimeMethods } from './runtimeMethod';
import type { RpcConnection } from './server';

const fakeEngine = (signedIn: boolean) => {
    let authenticated = signedIn;
    const listeners = new Set<() => void>();
    const engine = {
        session: {
            snapshot: () => ({ auth: { isAuthenticated: authenticated } }),
            subscribe: (listener: () => void) => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
            onLogout: () => () => undefined,
        },
        connection: {
            snapshot: () => ({ verifiedSlots: [] }),
            subscribe: () => () => undefined,
        },
    } as unknown as RuntimeEngine;
    return {
        engine,
        sign: (next: boolean) => {
            authenticated = next;
            listeners.forEach(listener => listener());
        },
    };
};

const fakeConnection = () => {
    const lines: unknown[] = [];
    const closers: (() => void)[] = [];
    const connection: RpcConnection = {
        push: line => lines.push(JSON.parse(line)),
        onClose: listener => {
            closers.push(listener);
            return () => undefined;
        },
    };
    return { connection, lines, close: () => closers.forEach(close => close()) };
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('the dou/runtime method', () => {
    it('reports the hold on watch and pushes each change to that connection', async () => {
        const host = createNodeRuntimeHost();
        const fake = fakeEngine(false);
        host.attach(fake.engine);
        const method = runtimeMethods(host)[RUNTIME_METHOD];
        const { connection, lines, close } = fakeConnection();

        expect(await method({ watch: true }, connection)).toEqual({ held: false });
        fake.sign(true);
        close();
        fake.sign(false);

        expect(lines).toEqual([{ jsonrpc: '2.0', method: RUNTIME_HELD, params: { held: true } }]);
    });

    it('answers a page request with the reply the page reads', async () => {
        const host = createNodeRuntimeHost();
        host.attach(fakeEngine(true).engine);
        const method = runtimeMethods(host)[RUNTIME_METHOD];
        const { connection } = fakeConnection();

        const answer = await method({ type: 'RuntimeHello', data: { contracts: [...RUNTIME_CONTRACTS] } }, connection);

        expect(answer).toMatchObject({ type: 'OnRuntimeHello', success: true, data: { sessionOwner: 'native' } });
    });

    it('pushes runtime events on the connection that subscribed', async () => {
        const host = createNodeRuntimeHost();
        host.attach(fakeEngine(true).engine);
        const method = runtimeMethods(host)[RUNTIME_METHOD];
        const { connection, lines } = fakeConnection();

        await method({ type: 'RuntimeHello', data: { contracts: [...RUNTIME_CONTRACTS] } }, connection);
        await method(
            {
                type: 'RuntimeSubscribe',
                data: { subscriptionId: 's1', target: 'connection', topic: 'snapshot', args: [] },
            },
            connection
        );
        await flush();

        expect(lines).toContainEqual({
            jsonrpc: '2.0',
            method: RUNTIME_PUSH,
            params: { type: 'OnRuntimeEvent', data: { subscriptionId: 's1', seq: 1, event: [{ verifiedSlots: [] }] } },
        });
    });

    it('refuses a request that is not a runtime request, and a call with no connection', async () => {
        const host = createNodeRuntimeHost();
        const method = runtimeMethods(host)[RUNTIME_METHOD];
        await expect(method({ type: 'StorageGet', data: {} }, fakeConnection().connection)).rejects.toThrow(
            /not a runtime request/
        );
        await expect(method({ watch: true })).rejects.toThrow(/socket connection/);
    });
});

import { createSocketEventLog } from '@chatic/agent-tools';

import { createNetSwitch } from '../net/netSwitch';
import { NET_GET, NET_SET, SOCKET_EVENTS, netMethods } from './netMethods';
import { CONCURRENT_METHODS } from './socket';

const setup = (allowed: boolean) => {
    const net = createNetSwitch({ allowed });
    const socketEvents = createSocketEventLog({ now: () => 7 });
    return { methods: netMethods({ net, socketEvents }), socketEvents };
};

describe('the network methods', () => {
    it('reads the switch and changes it when allowed', async () => {
        const { methods } = setup(true);
        expect(await methods[NET_GET](undefined)).toEqual({ allowed: true, offline: false, latencyMs: 0 });
        expect(await methods[NET_SET]({ offline: true, latencyMs: 50 })).toEqual({
            allowed: true,
            offline: true,
            latencyMs: 50,
            dropped: 0,
        });
    });

    it('refuses a change with not_allowed outside the dev stage and opt-in', async () => {
        const { methods } = setup(false);
        await expect(methods[NET_SET]({ offline: true })).rejects.toMatchObject({ code: 'not_allowed' });
        expect(await methods[NET_GET](undefined)).toEqual({ allowed: false, offline: false, latencyMs: 0 });
    });

    it('pages socket events after a cursor, waits for a new one and checks its numbers', async () => {
        const { methods, socketEvents } = setup(false);
        socketEvents.record({ kind: 'state', socket: 1, state: 'connecting' });
        socketEvents.record({ kind: 'state', socket: 1, state: 'open' });
        expect(await methods[SOCKET_EVENTS]({ limit: 1 })).toMatchObject({ cursor: 1, latest: 2 });
        const waiting = methods[SOCKET_EVENTS]({ cursor: 2, timeoutMs: 2000 });
        socketEvents.record({ kind: 'state', socket: 1, state: 'closed', reason: 'offline', code: 1006 });
        expect(await waiting).toEqual({
            entries: [{ seq: 3, at: 7, kind: 'state', socket: 1, state: 'closed', reason: 'offline', code: 1006 }],
            cursor: 3,
            latest: 3,
        });
        for (const params of [{ cursor: -1 }, { limit: 0 }, { timeoutMs: 'x' }]) {
            await expect(methods[SOCKET_EVENTS](params)).rejects.toMatchObject({ code: 'bad_params' });
        }
    });

    it('waits at most a minute', async () => {
        jest.useFakeTimers();
        try {
            const { methods } = setup(false);
            let done = false;
            const waiting = methods[SOCKET_EVENTS]({ timeoutMs: 999_999 }).then(page => {
                done = true;
                return page;
            });
            await jest.advanceTimersByTimeAsync(59_999);
            expect(done).toBe(false);
            await jest.advanceTimersByTimeAsync(1);
            expect(await waiting).toEqual({ entries: [], cursor: 0, latest: 0 });
        } finally {
            jest.useRealTimers();
        }
    });

    it('answers socket events out of order so a wait holds back no other method', () => {
        expect(CONCURRENT_METHODS).toContain(SOCKET_EVENTS);
    });
});

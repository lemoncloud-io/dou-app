import { MAX_LATENCY_MS, createNetSwitch, netFaultsAllowed } from './netSwitch';

describe('the network switch', () => {
    it('is allowed on the dev stage or with DOU_NET_FAULTS=1 only', () => {
        expect(netFaultsAllowed('dev', {})).toBe(true);
        expect(netFaultsAllowed('prod', { DOU_NET_FAULTS: '1' })).toBe(true);
        expect(netFaultsAllowed('prod', {})).toBe(false);
        expect(netFaultsAllowed('prod', { DOU_NET_FAULTS: 'true' })).toBe(false);
        expect(netFaultsAllowed(undefined, {})).toBe(false);
    });

    it('starts off and refuses every change with not_allowed when not allowed', () => {
        const net = createNetSwitch({ allowed: false });
        expect(net.state()).toEqual({ allowed: false, offline: false, latencyMs: 0 });
        for (const patch of [{ offline: true }, { latencyMs: 100 }, { dropSocket: true }, {}]) {
            expect(() => net.set(patch)).toThrow(expect.objectContaining({ code: 'not_allowed' }));
        }
        expect(net.state()).toEqual({ allowed: false, offline: false, latencyMs: 0 });
    });

    it('checks the fields', () => {
        const net = createNetSwitch({ allowed: true });
        for (const patch of [
            null,
            [],
            { offline: 'yes' },
            { latencyMs: -1 },
            { latencyMs: 1.5 },
            { latencyMs: MAX_LATENCY_MS + 1 },
            { dropSocket: 1 },
            { other: true },
        ]) {
            expect(() => net.set(patch)).toThrow(expect.objectContaining({ code: 'bad_params' }));
        }
    });

    it('goes offline, drops tracked sockets once, tells listeners and comes back', () => {
        const net = createNetSwitch({ allowed: true });
        const drops: string[] = [];
        net.track({ drop: reason => drops.push(`a:${reason}`) });
        const untrack = net.track({ drop: reason => drops.push(`b:${reason}`) });
        untrack();
        const changes = jest.fn();
        net.onChange(changes);
        expect(net.set({ offline: true, latencyMs: 250 })).toEqual({
            allowed: true,
            offline: true,
            latencyMs: 250,
            dropped: 1,
        });
        expect(drops).toEqual(['a:offline']);
        expect(net.set({ offline: true }).dropped).toBe(0);
        expect(net.set({ offline: false })).toMatchObject({ offline: false, latencyMs: 250 });
        expect(changes).toHaveBeenCalledTimes(2);
    });

    it('drops the live sockets on dropSocket without going offline', () => {
        const net = createNetSwitch({ allowed: true });
        const drop = jest.fn();
        net.track({ drop });
        expect(net.set({ dropSocket: true })).toMatchObject({ offline: false, dropped: 1 });
        expect(drop).toHaveBeenCalledWith('dropped');
        expect(net.set({ dropSocket: true }).dropped).toBe(0);
    });
});

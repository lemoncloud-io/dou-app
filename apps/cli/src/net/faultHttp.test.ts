import axios from 'axios';
import type { AxiosAdapter } from 'axios';

import { classifyError, ErrorType } from '@chatic/http';

import { installHttpFaults } from './faultHttp';
import { createNetSwitch } from './netSwitch';

const answered: AxiosAdapter = async config => ({
    data: { ok: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
});

describe('the HTTP faults', () => {
    let uninstall = (): void => undefined;
    const previousAdapter = axios.defaults.adapter;

    beforeEach(() => {
        axios.defaults.adapter = answered;
    });

    afterEach(() => {
        uninstall();
        axios.defaults.adapter = previousAdapter;
    });

    it('rejects axios requests with a network error the runtime reads as offline, and lets them through again', async () => {
        const net = createNetSwitch({ allowed: true });
        uninstall = installHttpFaults(net, { global: {} });
        const client = axios.create();
        await expect(client.get('https://api.example.test/x')).resolves.toMatchObject({ data: { ok: true } });
        net.set({ offline: true });
        const error = await client.get('https://api.example.test/x').catch((caught: unknown) => caught);
        expect(error).toMatchObject({ code: 'ERR_NETWORK', message: 'Network Error' });
        expect(classifyError(error)).toMatchObject({ type: ErrorType.NETWORK, shouldRetry: true, shouldLogout: false });
        net.set({ offline: false });
        await expect(client.get('https://api.example.test/x')).resolves.toMatchObject({ status: 200 });
    });

    it('waits the latency before each request and rejects one that went offline meanwhile', async () => {
        const net = createNetSwitch({ allowed: true });
        const sleeps: number[] = [];
        uninstall = installHttpFaults(net, {
            global: {},
            sleep: async ms => {
                sleeps.push(ms);
                if (sleeps.length === 2) net.set({ offline: true });
            },
        });
        const client = axios.create();
        net.set({ latencyMs: 300 });
        await expect(client.get('https://api.example.test/x')).resolves.toMatchObject({ status: 200 });
        await expect(client.get('https://api.example.test/x')).rejects.toMatchObject({ code: 'ERR_NETWORK' });
        expect(sleeps).toEqual([300, 300]);
    });

    it('wraps fetch the same way and restores both on uninstall', async () => {
        const net = createNetSwitch({ allowed: true });
        const fetch = jest.fn(async () => new Response('ok'));
        const scope = { fetch: fetch as unknown as typeof globalThis.fetch };
        uninstall = installHttpFaults(net, { global: scope });
        expect(axios.defaults.adapter).not.toBe(answered);
        net.set({ offline: true });
        const error = await scope.fetch('https://api.example.test/x').catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(TypeError);
        expect(classifyError(error).type).toBe(ErrorType.NETWORK);
        expect(fetch).not.toHaveBeenCalled();
        net.set({ offline: false });
        await scope.fetch('https://api.example.test/x');
        expect(fetch).toHaveBeenCalledTimes(1);
        uninstall();
        expect(scope.fetch).toBe(fetch);
        expect(axios.defaults.adapter).toBe(answered);
    });
});

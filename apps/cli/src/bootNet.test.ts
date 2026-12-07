import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { AxiosStatic } from 'axios';

import type { bootNode } from './boot';

type BootModule = { bootNode: typeof bootNode };

const isolated = async <T>(run: (boot: BootModule, axios: AxiosStatic) => Promise<T>): Promise<T> => {
    let result: Promise<T> | undefined;
    jest.isolateModules(() => {
        const boot = jest.requireActual<BootModule>('./boot');
        const axios = jest.requireActual<{ default: AxiosStatic }>('axios').default;
        result = run(boot, axios);
    });
    return result as Promise<T>;
};

describe('the boot wiring of the network switch', () => {
    let directory: string;
    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), 'dou-net-'));
    });
    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    it('installs no HTTP wrapper on a prod engine without the opt-in, and refuses to turn one on', () =>
        isolated(async ({ bootNode }, axios) => {
            const adapter = axios.defaults.adapter;
            const fetch = globalThis.fetch;
            const booted = await bootNode({ profile: directory, stage: 'prod', writeLine: () => undefined, env: {} });
            expect(axios.defaults.adapter).toBe(adapter);
            expect(globalThis.fetch).toBe(fetch);
            expect(booted.net?.net.state()).toEqual({ allowed: false, offline: false, latencyMs: 0 });
            expect(() => booted.net?.net.set({ offline: true })).toThrow(
                expect.objectContaining({ code: 'not_allowed' })
            );
            await booted.stop();
        }));

    it('wraps HTTP on a prod engine with DOU_NET_FAULTS=1 and unwraps it on stop', () =>
        isolated(async ({ bootNode }, axios) => {
            const adapter = axios.defaults.adapter;
            const fetch = globalThis.fetch;
            const booted = await bootNode({
                profile: directory,
                stage: 'prod',
                writeLine: () => undefined,
                env: { DOU_NET_FAULTS: '1' },
            });
            expect(axios.defaults.adapter).not.toBe(adapter);
            expect(globalThis.fetch).not.toBe(fetch);
            expect(booted.net?.net.state().allowed).toBe(true);
            await booted.stop();
            expect(axios.defaults.adapter).toBe(adapter);
            expect(globalThis.fetch).toBe(fetch);
        }));
});

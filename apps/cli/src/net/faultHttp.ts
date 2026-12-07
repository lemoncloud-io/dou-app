import axios, { AxiosError } from 'axios';
import type { AxiosAdapter, AxiosStatic, InternalAxiosRequestConfig } from 'axios';

import type { NetSwitch } from './netSwitch';

type Fetch = typeof globalThis.fetch;

export interface HttpFaultTargets {
    axios?: Pick<AxiosStatic, 'defaults' | 'getAdapter'>;
    global?: { fetch?: Fetch };
    sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export const offlineAxiosError = (config: InternalAxiosRequestConfig): AxiosError =>
    new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);

export const offlineFetchError = (): TypeError => new TypeError('fetch failed');

export const installHttpFaults = (net: NetSwitch, targets: HttpFaultTargets = {}): (() => void) => {
    const client = targets.axios ?? axios;
    const scope = targets.global ?? globalThis;
    const sleep = targets.sleep ?? wait;

    const gate = async (offline: () => Error): Promise<void> => {
        if (net.state().offline) throw offline();
        const { latencyMs } = net.state();
        if (latencyMs <= 0) return;
        await sleep(latencyMs);
        if (net.state().offline) throw offline();
    };

    const previousAdapter = client.defaults.adapter;
    const baseAdapter: AxiosAdapter = client.getAdapter(previousAdapter);
    const adapter: AxiosAdapter = async config => {
        await gate(() => offlineAxiosError(config));
        return baseAdapter(config);
    };
    client.defaults.adapter = adapter;

    const previousFetch = scope.fetch;
    const faultFetch = previousFetch
        ? ((async (...args: Parameters<Fetch>) => {
              await gate(offlineFetchError);
              return previousFetch(...args);
          }) as Fetch)
        : undefined;
    if (faultFetch) scope.fetch = faultFetch;

    return () => {
        if (client.defaults.adapter === adapter) client.defaults.adapter = previousAdapter;
        if (faultFetch && scope.fetch === faultFetch) scope.fetch = previousFetch;
    };
};

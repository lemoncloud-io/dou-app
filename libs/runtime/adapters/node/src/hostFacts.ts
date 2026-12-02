export interface NodeHostFacts {
    readonly platform: 'node';
    readonly userAgent: string;
    readonly deviceName?: string;
}

export interface NodeHostFactsOptions {
    userAgent: string;
    deviceName?: string;
}

export const nodeHostFacts =
    ({ userAgent, deviceName }: NodeHostFactsOptions): (() => NodeHostFacts) =>
    () =>
        Object.freeze({ platform: 'node', userAgent, ...(deviceName ? { deviceName } : {}) });

import type { AppBridgeHost } from '@chatic/bridge-host';

export const shellState: { isQuitting: boolean; mainHost: AppBridgeHost | null } = {
    isQuitting: false,
    mainHost: null,
};

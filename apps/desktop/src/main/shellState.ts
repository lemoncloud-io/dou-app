import type { AppBridgeHost } from '@chatic/bridge-host';

export const shellState: { isQuitting: boolean; installingUpdate: boolean; mainHost: AppBridgeHost | null } = {
    isQuitting: false,
    installingUpdate: false,
    mainHost: null,
};

import type { IWebBridgeClient } from '@chatic/bridge-client';

export type DesktopShellBridge = Pick<IWebBridgeClient, 'post' | 'request' | 'onEvent'>;

import type { IWebBridgeClient } from '@chatic/bridge-client';

export type ShellBridge = Pick<IWebBridgeClient, 'post' | 'request' | 'onEvent'>;

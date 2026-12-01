import type { IWebBridgeClient } from '@chatic/bridge-client';

export type CacheBridgeClient = Pick<IWebBridgeClient, 'request'>;

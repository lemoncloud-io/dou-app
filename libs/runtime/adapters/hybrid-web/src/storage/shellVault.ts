import { BridgeStorageChannel, webClient } from '@chatic/bridge-client';
import type { IWebBridgeClient } from '@chatic/bridge-client';
import { WebStore } from '@chatic/storage-web-local';
import { NativeSecureStore } from '@chatic/storage-vault-bridge';
import type { KeyValueStore } from '@chatic/storage-compose';

export interface ShellVaultOptions {
    client?: IWebBridgeClient;
    fallback?: KeyValueStore;
}

export const createShellVault = ({
    client = webClient,
    fallback = WebStore.session(),
}: ShellVaultOptions = {}): NativeSecureStore =>
    new NativeSecureStore({ channel: new BridgeStorageChannel(client, 'nativeSecure'), fallback });

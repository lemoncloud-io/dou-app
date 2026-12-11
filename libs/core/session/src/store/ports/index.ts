import { ForwardingPort } from './forwardingPort';
import { RawSlot } from './rawSlot';
import { PAIRED_CLOUD_NAMES_KEY, PAIRED_CLOUDS_KEY, SIGN_IN_METHOD_KEY } from './sessionKeys';
import { SessionStores } from './sessionStores';

import type { StorageLike } from '../jsonSlot';
import type { IRawSlot, ISessionStores } from './types';

export {
    DELEGATOR_ID_KEY,
    DEVICE_ID_KEY,
    isSessionKey,
    PAIRED_CLOUD_NAMES_KEY,
    PAIRED_CLOUDS_KEY,
    PLAIN_SESSION_IN_VAULT_KEY,
    PLAIN_SESSION_SYNCED_KEY,
    SECRET_LOGOUT_PENDING_KEY,
    SESSION_KEYS,
    SIGN_IN_METHOD_KEY,
    SIGN_OUT_KEEPS,
} from './sessionKeys';
export type { SessionKey } from './sessionKeys';
export type { IRawSlot, ISessionStores, PortName, SessionStoragePorts, StoragePortPair } from './types';

export const sessionStores: ISessionStores = new SessionStores();

export const secretPort: StorageLike = new ForwardingPort(sessionStores, 'secret');
export const plainPort: StorageLike = new ForwardingPort(sessionStores, 'plain');

export const pairedCloudsSlot: IRawSlot = new RawSlot(plainPort, PAIRED_CLOUDS_KEY);

export const pairedCloudNamesSlot: IRawSlot = new RawSlot(plainPort, PAIRED_CLOUD_NAMES_KEY);

export const signInMethodSlot: IRawSlot = new RawSlot(plainPort, SIGN_IN_METHOD_KEY);

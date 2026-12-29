export * from './store';

export { cloudStore, identityStore, relayStore } from './store/stores';
export type { CachedCloudTokens } from './store/cloudStore';
export { configureSessionStore } from './store/configure';
export {
    DELEGATOR_ID_KEY,
    DEVICE_ID_KEY,
    isSessionKey,
    pairedCloudNamesSlot,
    pairedCloudsSlot,
    PLAIN_SESSION_IN_VAULT_KEY,
    PLAIN_SESSION_SYNCED_KEY,
    SECRET_LOGOUT_PENDING_KEY,
    SESSION_KEYS,
    sessionStores,
    SIGN_IN_METHOD_KEY,
    signInMethodSlot,
    SIGN_OUT_KEEPS,
} from './store/ports';
export type { IRawSlot, ISessionStores, SessionKey, SessionStoragePorts } from './store/ports';
export type { StorageLike } from './store/jsonSlot';

export { msUntilExpiration, readTokenClaims } from './store/expiry';
export { credentialFreshness } from './store/credentialFreshness';
export type { ICredentialFreshness } from './store/credentialFreshness';
export * from './scope';

export { nativeTransportPorts } from './transport';
export type { NativeDeviceOptions } from './transport';
export { nativeForegroundPorts } from './foreground';
export type { AppStateSource } from './foreground';
export { nativeAuthPorts } from './auth';
export type { NativeAuthOptions } from './auth';
export { NATIVE_CACHE_ROUTE, nativeLocalCachePorts } from '@chatic/db-bridge';
export {
    NATIVE_VAULT_TIMEOUT_MS,
    keyValueStoreOn,
    nativeSecretStore,
    nativeStoragePorts,
    waitForUnlockedVault,
} from './storage';
export type {
    DeviceVault,
    KeyValueFile,
    NativeSecretStoreOptions,
    NativeStorageOptions,
    NativeStoragePorts,
} from './storage';

export { readNativeHostFacts } from './hostFacts';
export type { NativeHostFacts, NativeHostFactsOptions, PlatformSource } from './hostFacts';

export {
    NATIVE_RUNTIME_ENV_KEYS,
    NativeRuntimeEnvError,
    NativeRuntimeNoSessionError,
    loadNativeSession,
    missingNativeRuntimeEnv,
} from './boot';
export type { NativeRuntimeBoot, NativeSessionLoad } from './boot';
export { NATIVE_RELAY_GUARD_POLICY, runNativeRuntime } from './run';
export type { NativeRuntimeRunOptions } from './run';

export { conflicts, defineAdapter, defineRuntime, requires, startRuntime } from '@chatic/runtime/declare';
export {
    allModules,
    cacheModule,
    headlessModules,
    httpModule,
    minimalModules,
    pushModule,
    sessionModule,
    socketsModule,
    syncModule,
} from '@chatic/runtime/modules';
export type { ModuleName, RuntimeModule, RuntimeModules, RuntimeOf } from '@chatic/runtime/modules';
export type {
    Adapter,
    ChoiceLane,
    ChoiceOrigin,
    PortChoice,
    PortChoices,
    PortConstraint,
    PortDeclaration,
    PortName,
    RuntimeDeclaration,
    StartRuntimeOptions,
    StartedRuntime,
} from '@chatic/runtime/declare';
export {
    authMobile,
    cacheMobileSqlite,
    foregroundAppState,
    mobileHostFacts,
    storageMobileVault,
    transportMobile,
} from './adapters';
export type { MobileAdapter, MobileAuthOptions, MobileVaultStorageOptions } from './adapters';

export { RUNTIME_CONTRACTS, RUNTIME_LISTENER_MARKER, createRuntimeBridgeHost } from '@chatic/runtime/remote';
export { setSecretLogoutPending } from '@chatic/runtime/engine';
export type { RuntimeBridgeHost, RuntimeHostAnswer, RuntimePayloadSample } from '@chatic/runtime/remote';

export { SUB_WEB_VIEW_ALLOWED, checkSubWebViewRuntimeRequest, subWebViewAllowedFor } from '@chatic/runtime/remote';
export type { RuntimeEngine } from '@chatic/runtime/engine';
export type { SubWebViewRuntimeCheck, SubWebViewWhitelistEntry } from '@chatic/runtime/remote';

export { readShareCredential } from '@chatic/runtime/engine';
export type { ShareCredential } from '@chatic/runtime/engine';

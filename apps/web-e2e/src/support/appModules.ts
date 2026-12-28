import { BUILT_APP } from './env';

const APP_MODULE_SOURCES = {
    guestCloudStore: 'src/app/features/invite/stores/useGuestCloudStore.ts',
    storage: 'src/app/storage/index.ts',
} as const;

export type AppModule = keyof typeof APP_MODULE_SOURCES;

export const appModuleEntries = (webRoot: string): Record<string, string> =>
    Object.fromEntries(
        Object.entries(APP_MODULE_SOURCES).map(([name, source]) => [`e2e-${name}`, `${webRoot}/${source}`])
    );

export const appModuleUrl = (name: AppModule): string =>
    BUILT_APP ? `/assets/e2e-${name}.js` : `/${APP_MODULE_SOURCES[name]}`;

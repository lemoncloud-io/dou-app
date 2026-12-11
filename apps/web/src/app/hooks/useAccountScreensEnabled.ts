import { runtime } from '@chatic/runtime-react';

export const useAccountScreensEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.accountScreens') === true;

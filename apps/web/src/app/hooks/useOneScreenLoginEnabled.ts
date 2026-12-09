import { runtime } from '@chatic/runtime-react';

export const useOneScreenLoginEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.oneScreenLogin') === true;

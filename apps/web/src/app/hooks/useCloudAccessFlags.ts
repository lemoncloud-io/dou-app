import { runtime } from '@chatic/runtime-react';

export const useInviteAcceptPhoneVerifyEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.inviteAcceptPhoneVerify') === true;

export const useGuestCloudSaveEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.guestCloudSave') === true;

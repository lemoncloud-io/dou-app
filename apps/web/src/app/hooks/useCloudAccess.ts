import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { runtime } from '@chatic/runtime-react';

export const useInviteAcceptPhoneVerifyEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.inviteAcceptPhoneVerify') === true;

export const useGuestCloudSaveEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.guestCloudSave') === true;

export const signedInAccountId = (): string | null => {
    const account = runtime.session.getRelaySessionUser() as { id?: string; userRole?: string } | null;
    if (!account?.id || account.userRole === 'guest') return null;
    return account.id;
};

export const useSignedInAccountId = (): string | null => {
    const session = runtime.session.useGlobalSession();
    return useMemo(() => signedInAccountId(), [session]);
};

export const joinedCloudsKey = (accountId: string | null) => ['clouds', 'joined', accountId ?? 'none'] as const;

export const useJoinedCloudList = () => {
    const enabled = useGuestCloudSaveEnabled();
    const accountId = useSignedInAccountId();
    const { auth } = runtime.data.useRuntimeRepositories();
    return useQuery({
        queryKey: joinedCloudsKey(accountId),
        queryFn: () => auth.listJoinedClouds(),
        enabled: enabled && !!accountId,
        refetchOnWindowFocus: false,
        staleTime: 30_000,
    });
};

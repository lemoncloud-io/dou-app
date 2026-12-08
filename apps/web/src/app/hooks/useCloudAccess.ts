import { useQuery } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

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

const focus = { tick: 0, listeners: new Set<() => void>() };

const onFocus = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    focus.tick += 1;
    focus.listeners.forEach(listener => listener());
};

const subscribeFocus = (listener: () => void) => {
    if (focus.listeners.size === 0 && typeof window !== 'undefined') {
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onFocus);
    }
    focus.listeners.add(listener);
    return () => {
        focus.listeners.delete(listener);
        if (focus.listeners.size === 0 && typeof window !== 'undefined') {
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onFocus);
        }
    };
};

export const useFocusTick = (): number => useSyncExternalStore(subscribeFocus, () => focus.tick);

export const useSignedInAccountId = (): string | null => {
    const relayUser = runtime.session.useRelaySessionUser();
    const focusTick = useFocusTick();
    return useMemo(() => signedInAccountId(), [relayUser, focusTick]);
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
        refetchOnWindowFocus: true,
        staleTime: 30_000,
    });
};

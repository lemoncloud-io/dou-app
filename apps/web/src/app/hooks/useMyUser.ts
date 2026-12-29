import { useCallback, useEffect, useMemo, useState } from 'react';

import { runtime, type DomainUser } from '@chatic/runtime-react';
import type { AccountView, LinkedAccountsView, UserView } from '@lemoncloud/chatic-backend-api';

export type MyUser = DomainUser & {
    photo?: string;
    uploadId?: string;
    email?: string;
    link$?: LinkedAccountsView;
    account$?: Pick<AccountView, 'stereo'>;
    userRole?: string;
};

const ACCOUNT_FIELDS = ['name', 'nick', 'photo', 'thumbnail', 'uploadId', 'email', 'link$', 'account$'] as const;

const accountFieldsOf = (view: UserView | undefined): Record<string, unknown> => {
    const patch: Record<string, unknown> = {};
    if (!view) return patch;
    for (const field of ACCOUNT_FIELDS) {
        const value = (view as unknown as Record<string, unknown>)[field];
        if (value !== undefined) patch[field] = value;
    }
    return patch;
};

interface AccountProfileRead {
    me: MyUser | null;
    isLoaded: boolean;
    refresh: () => void;
}

export const useAccountProfile = (): AccountProfileRead => {
    const isRelayVerified = runtime.connection.useSlotVerified(runtime.connection.RELAY_SLOT);
    const me = (runtime.session.useRelaySessionUser() as MyUser | null) ?? null;
    const [loadedFor, setLoadedFor] = useState<string | null>(null);
    const [answer, setAnswer] = useState<{ accountId: string | null; fields: string[] } | null>(null);
    const [round, setRound] = useState(0);
    const refresh = useCallback(() => setRound(count => count + 1), []);

    useEffect(() => {
        if (!isRelayVerified) return;
        let cancelled = false;
        const accountId = (runtime.session.getRelaySessionUser() as MyUser | null)?.id ?? null;
        void (async () => {
            try {
                const response = await runtime.session.fetchAccountProfile();
                if (cancelled) return;
                const view = (response?.$user ?? (response as unknown)) as UserView | undefined;
                const patch = accountFieldsOf(view);
                if (Object.keys(patch).length) runtime.session.patchRelaySessionUser(patch);
                if (view) setAnswer({ accountId, fields: Object.keys(patch) });
            } catch {
                // Nothing to do and nothing to say: a missed refresh leaves the token value standing.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [isRelayVerified, round]);

    const accountId = me?.id ?? null;
    const hasLanded =
        !!me &&
        accountId !== null &&
        accountId === answer?.accountId &&
        answer.fields.every(field => (me as unknown as Record<string, unknown>)[field] !== undefined);

    if (hasLanded && loadedFor !== accountId) setLoadedFor(accountId);

    const isLoaded = hasLanded || (accountId !== null && loadedFor === accountId);

    return { me, isLoaded, refresh };
};

export const useMyUser = (): MyUser | null => useAccountProfile().me;

export const useIsAccountGuest = (): boolean => {
    const session = runtime.session.useGlobalSession();
    return useMemo(() => {
        const account = runtime.session.getRelaySessionUser() as MyUser | null;
        return !account || account.userRole === 'guest';
    }, [session]);
};

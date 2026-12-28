import { useCallback, useEffect, useMemo, useState } from 'react';

import type { LinkedAccountsView } from '@lemoncloud/chatic-backend-api';

import { RELAY_CLOUD_ID, runtime } from '@chatic/runtime-react';

import type { AvatarChange } from '../utils/prepareAvatar';

export interface RelayAccount {
    name?: string;
    photo?: string;
    uploadId?: string;
    email?: string;
    userRole?: string;
    link$?: LinkedAccountsView;
}

export interface RelayAccountUpdate {
    name: string;
    avatar?: AvatarChange;
}

export const isRelayGuest = (): boolean => {
    const account = runtime.session.getRelaySessionUser() as RelayAccount | null;
    return !account || account.userRole === 'guest';
};

export const useRelayAccount = () => {
    const isRelayVerified = runtime.connection.useSlotVerified(runtime.connection.RELAY_SLOT);
    const session = runtime.session.useGlobalSession();
    const account = useMemo(() => (runtime.session.getRelaySessionUser() as RelayAccount | null) ?? null, [session]);
    const [isMutating, setIsMutating] = useState(false);

    useEffect(() => {
        if (!isRelayVerified) return;
        let cancelled = false;
        void (async () => {
            try {
                const response = await runtime.session.fetchAccountProfile();
                if (cancelled) return;
                const view = ((response as unknown as { $user?: Record<string, unknown> } | undefined)?.$user ??
                    response ??
                    {}) as Record<string, unknown>;
                const patch: Record<string, unknown> = {};
                if (typeof view.name === 'string') patch.name = view.name;
                if (typeof view.photo === 'string') patch.photo = view.photo;
                if (typeof view.uploadId === 'string') patch.uploadId = view.uploadId;
                if (typeof view.email === 'string') patch.email = view.email;
                if (view.link$ && typeof view.link$ === 'object') patch.link$ = view.link$;
                if (Object.keys(patch).length) runtime.session.patchRelaySessionUser(patch);
            } catch {
                // Nothing to do and nothing to say: a missed refresh leaves the
                // token value standing.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [isRelayVerified]);

    const updateAccount = useCallback(async ({ name, avatar }: RelayAccountUpdate): Promise<unknown> => {
        setIsMutating(true);
        try {
            const image = await runtime.avatar.avatarFieldsOf(avatar, { cid: RELAY_CLOUD_ID, field: 'photo' });
            const updated = (await runtime.session.updateAccountProfile({ name, ...image })) as unknown as Record<
                string,
                unknown
            >;
            runtime.session.patchRelaySessionUser({
                name: (updated.name as string | undefined) ?? name,
                ...image,
                ...(image?.photo && typeof updated.photo === 'string' ? { photo: updated.photo } : {}),
            });
            return updated;
        } finally {
            setIsMutating(false);
        }
    }, []);

    return { account, isRelayVerified, updateAccount, isMutating };
};

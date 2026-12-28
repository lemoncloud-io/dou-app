import { useEffect, useMemo, useState } from 'react';

import { accountAvatar, avatarOf, firstAvatar, type AvatarRef } from '@chatic/data-model';
import type { DomainUser } from '@chatic/runtime/api';
import { getActiveSessionUser } from '@chatic/runtime/api';
import { useGlobalSession } from './useGlobalSession';

import { useRuntimeRepositories } from '../../../../data/hooks/useRuntimeRepositories';

type SessionUserView = DomainUser & { userRole?: string; userStatus?: string; photo?: string; uploadId?: string };

export interface SessionProfile {
    userRole: string | null;
    isGuest: boolean;
    isCloudActive: boolean;
    userName: string;
    photo?: string;
    avatar: AvatarRef;
}

const seedAvatar = (cloudId: string | null, user: SessionUserView | null): AvatarRef =>
    cloudId ? avatarOf({ cid: cloudId, uploadId: user?.uploadId, legacy: user?.photo }) : accountAvatar(user);

const cachedAvatar = (cloudId: string | null, user: SessionUserView | null): AvatarRef =>
    user?.cid ? avatarOf({ cid: user.cid, uploadId: user.uploadId, legacy: user.photo }) : seedAvatar(cloudId, user);

export const useRuntimeProfile = (): SessionProfile => {
    const { user } = useRuntimeRepositories();
    const session = useGlobalSession();
    const uid = session.identity.userId ?? '';
    const isCloudActive = session.cloud.isActive;

    const [cachedUser, setCachedUser] = useState<SessionUserView | null>(
        () => getActiveSessionUser() as SessionUserView | null
    );

    useEffect(() => {
        if (!uid) {
            setCachedUser(null);
            return;
        }
        setCachedUser(getActiveSessionUser() as SessionUserView | null);
        return user.observeItem(uid, next => {
            if (next) setCachedUser(next as unknown as SessionUserView);
        });
    }, [user, uid]);

    return useMemo(() => {
        const cached = cachedUser;
        const seed = getActiveSessionUser() as SessionUserView | null;
        const seedCloudId = isCloudActive ? session.cloud.cloudId : null;
        const userRole = cached?.userRole ?? seed?.userRole ?? null;
        return {
            userRole,
            isGuest: userRole === 'guest',
            isCloudActive,
            userName: cached?.name || seed?.name || 'Unknown',
            photo: cached?.photo ?? seed?.photo,
            avatar: firstAvatar(cachedAvatar(seedCloudId, cached), seedAvatar(seedCloudId, seed)),
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cachedUser, session]);
};

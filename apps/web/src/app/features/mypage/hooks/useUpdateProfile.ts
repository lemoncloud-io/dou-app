import { useMutation } from '@tanstack/react-query';

import type { UserView } from '@lemoncloud/chatic-backend-api';
import { runtime, RELAY_CLOUD_ID } from '@chatic/runtime-react';

import type { AvatarChange } from '../../../utils/prepareAvatar';

interface UpdateProfileData {
    name?: string;
    avatar?: AvatarChange;
}

export const useUpdateProfile = () => {
    return useMutation({
        mutationFn: async ({ name, avatar }: UpdateProfileData) => {
            const image = await runtime.avatar.avatarFieldsOf(avatar, { cid: RELAY_CLOUD_ID, field: 'photo' });
            const updated: UserView = await runtime.session.updateAccountProfile({ name, ...image });
            const view = (updated ?? {}) as unknown as Record<string, unknown>;
            runtime.session.patchRelaySessionUser({
                name: (view.name as string | undefined) ?? name,
                ...image,
                ...(image?.photo && typeof view.photo === 'string' ? { photo: view.photo } : {}),
            });
            return { name, ...image };
        },
    });
};

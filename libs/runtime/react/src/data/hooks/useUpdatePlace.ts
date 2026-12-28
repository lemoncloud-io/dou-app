import { useCallback, useState } from 'react';

import type { DomainPlace } from '@chatic/data-model';
import { selectedCloudAvatar, type AvatarChange } from '@chatic/runtime/api/avatar';

import { useRuntimeRepositories } from './useRuntimeRepositories';

export interface UpdatePlaceInput {
    id: string;
    name?: string;
    thumbnail?: string;
    desc?: string;
    avatar?: AvatarChange;
}

export const useUpdatePlace = () => {
    const { place: placeRepository } = useRuntimeRepositories();
    const [isPending, setIsPending] = useState(false);

    const updatePlace = useCallback(
        async ({ avatar, ...fields }: UpdatePlaceInput): Promise<DomainPlace> => {
            setIsPending(true);
            try {
                return await placeRepository.updatePlace({ ...fields, ...(await selectedCloudAvatar(avatar)) });
            } finally {
                setIsPending(false);
            }
        },
        [placeRepository]
    );

    return { updatePlace, isPending };
};

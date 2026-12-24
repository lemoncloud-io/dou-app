import { useCallback } from 'react';

import type { DomainPlace } from '@chatic/data-model';
import { selectedCloudAvatar, type AvatarChange } from '@chatic/runtime/api/avatar';

import { useRuntimeRepositories } from './useRuntimeRepositories';

export interface CreatePlaceInput {
    name: string;
    avatar?: AvatarChange;
}

export const useCreatePlace = () => {
    const { place: placeRepository } = useRuntimeRepositories();

    const createPlace = useCallback(
        async ({ name, avatar }: CreatePlaceInput): Promise<DomainPlace> =>
            placeRepository.createPlace({ name, ...(await selectedCloudAvatar(avatar ?? undefined)) }),
        [placeRepository]
    );

    return { createPlace };
};

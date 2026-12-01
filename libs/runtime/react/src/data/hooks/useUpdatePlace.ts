import { useCallback, useState } from 'react';

import type { DomainPlace } from '@chatic/data-model';

import { useRuntimeRepositories } from './useRuntimeRepositories';

export interface UpdatePlaceInput {
    id: string;
    name?: string;
    thumbnail?: string;
    desc?: string;
}

export const useUpdatePlace = () => {
    const { place: placeRepository } = useRuntimeRepositories();
    const [isPending, setIsPending] = useState(false);

    const updatePlace = useCallback(
        async (input: UpdatePlaceInput): Promise<DomainPlace> => {
            setIsPending(true);
            try {
                return await placeRepository.updatePlace(input);
            } finally {
                setIsPending(false);
            }
        },
        [placeRepository]
    );

    return { updatePlace, isPending };
};

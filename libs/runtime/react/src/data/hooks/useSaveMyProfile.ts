import { useCallback, useState } from 'react';

import type { DomainProfile } from '@chatic/data-model';
import type { ProfileBody } from '@lemoncloud/chatic-socials-api';

import { liveRuntimeGroups, type RuntimeGroups } from './runtimeGroups';

export interface SaveMyProfile {
    save(body: ProfileBody): Promise<DomainProfile>;
    isSaving: boolean;
}

export const createSaveMyProfileHook = (groupsOf: () => RuntimeGroups) => {
    const useBoundSaveMyProfile = (): SaveMyProfile => {
        const { data, session } = groupsOf();
        const { profile: profileRepository } = data.useRuntimeRepositories();
        const { selectedSiteId } = session.useSessionSelection();
        const [isSaving, setIsSaving] = useState(false);

        const save = useCallback(
            async (body: ProfileBody): Promise<DomainProfile> => {
                setIsSaving(true);
                try {
                    return await profileRepository.setMyProfile(body, selectedSiteId ?? '');
                } finally {
                    setIsSaving(false);
                }
            },
            [profileRepository, selectedSiteId]
        );

        return { save, isSaving };
    };
    return useBoundSaveMyProfile;
};

export const useSaveMyProfile = createSaveMyProfileHook(liveRuntimeGroups);

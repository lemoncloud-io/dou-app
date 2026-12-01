import { useCallback, useEffect, useState } from 'react';

import { logger } from '@chatic/bridges';
import type { DomainProfile } from '@chatic/data-model';

import { liveRuntimeGroups, type RuntimeGroups } from './runtimeGroups';

export interface MyProfile {
    profile: DomainProfile | null;
    isLoading: boolean;
    load(): Promise<DomainProfile | null>;
}

const inFlightByProfileId = new Map<string, Promise<unknown>>();

export const createMyProfileHook = (groupsOf: () => RuntimeGroups) => {
    const useBoundMyProfile = (): MyProfile => {
        const { data, session, connection } = groupsOf();
        const { profile: profileRepository } = data.useRuntimeRepositories();
        const { isVerified } = connection.useRuntimeSocketState();
        const { selectedSiteId: sid } = session.useSessionSelection();
        const { userId: uid } = session.useSessionIdentity();

        const profileId = sid && uid ? `${sid}@${uid}` : null;
        const [profile, setProfile] = useState<DomainProfile | null>(null);
        const [isLoading, setIsLoading] = useState(false);

        // ratchet-allow useEffect -- subscribes to my profile row in the cache and starts its read
        useEffect(() => {
            if (!profileId) {
                setProfile(null);
                return;
            }
            const unsubscribe = profileRepository.observeItem(profileId, setProfile);
            if (isVerified && !inFlightByProfileId.has(profileId)) {
                const request = profileRepository
                    .getMyProfile()
                    .catch(() => undefined)
                    .finally(() => {
                        inFlightByProfileId.delete(profileId);
                    });
                inFlightByProfileId.set(profileId, request);
            }
            return unsubscribe;
        }, [profileRepository, profileId, isVerified]);

        const load = useCallback(async (): Promise<DomainProfile | null> => {
            setIsLoading(true);
            try {
                const result = await profileRepository.getMyProfile();
                setProfile(result);
                return result;
            } catch (error) {
                logger.error('PROFILE', '[useMyProfile] load failed → fall back to Global', { error });
                setProfile(null);
                return null;
            } finally {
                setIsLoading(false);
            }
        }, [profileRepository]);

        return { profile, isLoading, load };
    };
    return useBoundMyProfile;
};

export const useMyProfile = createMyProfileHook(liveRuntimeGroups);

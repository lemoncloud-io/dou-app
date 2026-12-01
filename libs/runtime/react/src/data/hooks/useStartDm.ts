import { useCallback, useEffect, useRef, useState } from 'react';

import { logger } from '@chatic/bridges';
import { RELAY_CLOUD_ID, type DomainChannel } from '@chatic/data-model';

import { liveRuntimeGroups, type RuntimeGroups } from './runtimeGroups';

export type StartDmKind = 'dm' | 'self';

export interface StartDmOpened {
    kind: StartDmKind;
    room: DomainChannel & { id: string };
    cloudId: string | null;
    replace: boolean;
    isMounted: boolean;
}

export interface UseStartDmOptions {
    requirePlace?: boolean;
    onOpen?(opened: StartDmOpened): void;
    onError?(error: unknown, kind: StartDmKind): void;
}

export interface StartDmCallOptions {
    replace?: boolean;
}

export interface StartDm {
    startDm(peerId: string, options?: StartDmCallOptions): Promise<DomainChannel | null>;
    openSelf(): Promise<DomainChannel | null>;
    isStarting: boolean;
    isAvailable: boolean;
    canOpenSelf: boolean;
}

export const createStartDmHook = (groupsOf: () => RuntimeGroups) => {
    const useBoundStartDm = (options: UseStartDmOptions = {}): StartDm => {
        const { data, session } = groupsOf();
        const { channel: channelRepository } = data.useRuntimeRepositories();
        const { switchesSettled, liveSelection } = data.useSwitchGuard();
        const cloudId = session.useGlobalSession().cloud.cloudId;
        const { selectedSiteId } = session.useSessionSelection();
        const hasCloud = !!cloudId && cloudId !== RELAY_CLOUD_ID;
        const isAvailable = hasCloud && (!options.requirePlace || !!selectedSiteId);
        const canOpenSelf = hasCloud && !!selectedSiteId;

        const optionsRef = useRef(options);
        optionsRef.current = options;
        const cloudIdRef = useRef(cloudId);
        cloudIdRef.current = cloudId;
        const placeIdRef = useRef(selectedSiteId);
        placeIdRef.current = selectedSiteId;
        const inFlightRef = useRef(false);
        const [isStarting, setIsStarting] = useState(false);
        const mountedRef = useRef(true);
        // ratchet-allow useEffect -- tracks whether the caller is still mounted when a start resolves
        useEffect(() => {
            mountedRef.current = true;
            return () => {
                mountedRef.current = false;
            };
        }, []);

        const open = useCallback(
            async (
                kind: StartDmKind,
                request: () => Promise<DomainChannel>,
                replace: boolean
            ): Promise<DomainChannel | null> => {
                if (inFlightRef.current) return null;
                const startedIn = cloudIdRef.current;
                const startedAt = placeIdRef.current;
                inFlightRef.current = true;
                setIsStarting(true);
                try {
                    if (kind === 'dm') {
                        await switchesSettled();
                        const now = liveSelection();
                        if (now.cloudId !== startedIn || now.placeId !== startedAt) return null;
                    }
                    const room = await request();
                    if (!room?.id) throw new Error('[useStartDm] the room came back without an id');
                    if (liveSelection().cloudId !== startedIn) return null;
                    if (kind === 'dm' && room.sid && startedAt && room.sid !== startedAt) {
                        logger.warn('CHANNEL', '[useStartDm] the room is in another place than it was asked from', {
                            startedAt,
                            roomPlaceId: room.sid,
                        });
                    }
                    optionsRef.current.onOpen?.({
                        kind,
                        room: room as StartDmOpened['room'],
                        cloudId: startedIn,
                        replace,
                        isMounted: mountedRef.current,
                    });
                    return room;
                } catch (error) {
                    logger.error('CHANNEL', '[useStartDm] start failed', { kind, cloudId: startedIn, error });
                    optionsRef.current.onError?.(error, kind);
                    return null;
                } finally {
                    inFlightRef.current = false;
                    if (mountedRef.current) setIsStarting(false);
                }
            },
            [switchesSettled, liveSelection]
        );

        const startDm = useCallback(
            (peerId: string, callOptions?: StartDmCallOptions): Promise<DomainChannel | null> =>
                isAvailable && peerId
                    ? open('dm', () => channelRepository.startDm({ peerId }), !!callOptions?.replace)
                    : Promise.resolve(null),
            [open, channelRepository, isAvailable]
        );

        const openSelf = useCallback(
            (): Promise<DomainChannel | null> =>
                canOpenSelf && selectedSiteId
                    ? open('self', () => channelRepository.getSelfChannel(undefined, selectedSiteId), false)
                    : Promise.resolve(null),
            [open, channelRepository, canOpenSelf, selectedSiteId]
        );

        return { startDm, openSelf, isStarting, isAvailable, canOpenSelf };
    };
    return useBoundStartDm;
};

export const useStartDm = createStartDmHook(liveRuntimeGroups);

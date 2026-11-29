import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime, RELAY_CLOUD_ID, type DomainChannel } from '@chatic/runtime-react';
import { logger } from '@chatic/bridges';
import { useNavigateWithTransition } from '@chatic/shared';
import { toast } from '@chatic/ui-kit/components/ui/use-toast';

import { ROUTES } from '../../../routes/paths';
import { requestBackgroundRefresh } from '../../../runtime/backgroundRefresh';

export interface StartDmOptions {
    replace?: boolean;
}

export interface UseStartDmResult {
    startDm: (peerId: string, options?: StartDmOptions) => Promise<DomainChannel | null>;
    isStarting: boolean;
    isAvailable: boolean;
}

export const useStartDm = (): UseStartDmResult => {
    const { t } = useTranslation();
    const { channel: channelRepository } = runtime.data.useRuntimeRepositories();
    const navigate = useNavigateWithTransition();
    const { switchesSettled, liveSelection } = runtime.data.useSwitchGuard();
    const { selectedCloudId, selectedSiteId } = runtime.session.useSessionSelection();
    const isAvailable = !!selectedCloudId && selectedCloudId !== RELAY_CLOUD_ID && !!selectedSiteId;

    const cloudIdRef = useRef(selectedCloudId);
    cloudIdRef.current = selectedCloudId;
    const placeIdRef = useRef(selectedSiteId);
    placeIdRef.current = selectedSiteId;
    const inFlightRef = useRef(false);
    const [isStarting, setIsStarting] = useState(false);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const startDm = useCallback(
        async (peerId: string, options?: StartDmOptions): Promise<DomainChannel | null> => {
            if (!isAvailable || !peerId || inFlightRef.current) return null;
            const startedIn = cloudIdRef.current;
            const startedAt = placeIdRef.current;
            inFlightRef.current = true;
            setIsStarting(true);
            try {
                await switchesSettled();
                const now = liveSelection();
                if (now.cloudId !== startedIn || now.placeId !== startedAt) return null;

                const room = await channelRepository.startDm({ peerId });
                if (!room?.id) throw new Error('[useStartDm] the room came back without an id');
                if (liveSelection().cloudId !== startedIn) return null;
                if (room.sid && startedAt && room.sid !== startedAt) {
                    logger.warn('CHANNEL', '[useStartDm] the room is in another place than it was asked from', {
                        startedAt,
                        roomPlaceId: room.sid,
                    });
                }
                if (!room.sid) void requestBackgroundRefresh();
                if (mountedRef.current) navigate(ROUTES.channels.room(room.id), { replace: !!options?.replace });
                return room;
            } catch (error) {
                logger.error('CHANNEL', '[useStartDm] start failed', { cloudId: startedIn, error });
                toast({ variant: 'destructive', title: t('cloudDm.picker.failed') });
                return null;
            } finally {
                inFlightRef.current = false;
                if (mountedRef.current) setIsStarting(false);
            }
        },
        [channelRepository, navigate, switchesSettled, liveSelection, isAvailable, t]
    );

    return { startDm, isStarting, isAvailable };
};

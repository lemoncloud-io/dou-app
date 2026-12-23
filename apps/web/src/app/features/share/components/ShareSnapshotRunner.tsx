import { useEffect, useMemo, useRef } from 'react';

import { logger } from '@chatic/logger';
import { runtime, type ShareDestinationsSnapshot } from '@chatic/runtime-react';

import { useActiveCloudPlaces } from '../../../hooks';
import { useShareDestinations } from '../hooks/useShareDestinations';
import { buildShareSnapshot, snapshotKey } from '../lib/shareSnapshot';

export const SNAPSHOT_DEBOUNCE_MS = 2_000;

const save = (snapshot: ShareDestinationsSnapshot | null) => {
    const source = runtime.links.shareIntake;
    if (!source) return;
    source.saveDestinations(snapshot).catch((error: unknown) => {
        logger.warn('file.share_destinations_save_failed', 'share: the room list for the share sheet was not saved', {
            error,
        });
    });
};

export const ShareSnapshotRunner = () => {
    const { selectedCloudId, selectedSiteId } = runtime.session.useSessionSelection();
    const { places } = useActiveCloudPlaces();
    const { destinations, isLoading } = useShareDestinations();
    const placeName = places.find(place => place.id === selectedSiteId)?.name ?? '';
    const lastKeyRef = useRef<string | null>(null);
    const latestRef = useRef<ShareDestinationsSnapshot | null>(null);

    const snapshot = useMemo(
        () =>
            selectedCloudId && selectedSiteId && !isLoading
                ? buildShareSnapshot({
                      cid: selectedCloudId,
                      siteId: selectedSiteId,
                      placeName,
                      destinations,
                      savedAt: 0,
                  })
                : null,
        [selectedCloudId, selectedSiteId, placeName, destinations, isLoading]
    );

    // ratchet-allow useEffect -- the shell keeps the room list the share extension reads; it is written after the list settles
    useEffect(() => {
        latestRef.current = snapshot;
        if (!snapshot) return;
        const key = snapshotKey(snapshot);
        if (key === lastKeyRef.current) return;
        const timer = window.setTimeout(() => {
            lastKeyRef.current = key;
            save({ ...snapshot, savedAt: Date.now() });
        }, SNAPSHOT_DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [snapshot]);

    // ratchet-allow useEffect -- leaving for another app is when a share starts, so the extension gets the credential the app holds now
    useEffect(() => {
        const onVisibility = () => {
            const latest = latestRef.current;
            if (document.visibilityState !== 'hidden' || !latest) return;
            lastKeyRef.current = snapshotKey(latest);
            save({ ...latest, savedAt: Date.now() });
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    // ratchet-allow useEffect -- signing out must take the room list away from the share extension
    useEffect(() => () => save(null), []);

    return null;
};

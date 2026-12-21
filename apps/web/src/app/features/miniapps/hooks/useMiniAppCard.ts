import { useQuery } from '@tanstack/react-query';

import { miniAppCardOf, MiniAppMetaUnreachable, type MiniAppCard } from '@chatic/mini-app-host';
import type { DomainMiniApp } from '@chatic/runtime-react';

import { readMiniAppIcon, readMiniAppMeta, readStoredMiniAppMeta, storeMiniAppMeta } from '../utils/miniAppMeta';

const STALE_MS = 60 * 60 * 1000;

export const useMiniAppCard = (cloudId: string, app: DomainMiniApp): MiniAppCard & { iconSource?: string } => {
    const active = app.status === 'active';
    const stored = active ? readStoredMiniAppMeta(cloudId, app.id, app.url) : null;
    const meta = useQuery({
        queryKey: ['miniAppMeta', cloudId, app.id, app.url],
        queryFn: async () => {
            const kept = readStoredMiniAppMeta(cloudId, app.id, app.url)?.meta ?? null;
            let next = kept;
            try {
                next = await readMiniAppMeta(app.url);
            } catch (e) {
                if (!(e instanceof MiniAppMetaUnreachable)) throw e;
            }
            storeMiniAppMeta(cloudId, app.id, { url: app.url, meta: next, readAt: Date.now() });
            return next;
        },
        ...(stored ? { initialData: stored.meta, initialDataUpdatedAt: stored.readAt } : {}),
        enabled: active,
        staleTime: STALE_MS,
        retry: false,
        refetchOnWindowFocus: false,
    });
    const card = miniAppCardOf(app, active ? (meta.data ?? null) : null);
    const icon = useQuery({
        queryKey: ['miniAppIcon', card.icon, app.url],
        queryFn: () => readMiniAppIcon(card.icon as string, app.url),
        enabled: !!card.icon,
        staleTime: Infinity,
        retry: false,
        refetchOnWindowFocus: false,
    });
    return card.icon && icon.data ? { ...card, iconSource: icon.data } : card;
};

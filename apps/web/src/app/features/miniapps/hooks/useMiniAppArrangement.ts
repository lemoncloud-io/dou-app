import { useMemo } from 'react';

import { runtime } from '@chatic/runtime-react';

import { normalizeArrangements, NOT_ARRANGED, type MiniAppArrangement } from '../utils/arrangement';

const KEY = 'ui.miniAppArrangement';
const NO_CLOUD = 'home';

export const useMiniAppArrangement = (cloudId: string | null) => {
    const scope = cloudId ?? NO_CLOUD;
    const raw = runtime.settings.useConfigValue<unknown>(KEY);
    const arrangement = useMemo(() => normalizeArrangements(raw)[scope] ?? NOT_ARRANGED, [raw, scope]);

    const save = (change: Partial<MiniAppArrangement>) => {
        const all = normalizeArrangements(runtime.settings.get(KEY));
        const next = { ...all, [scope]: { ...(all[scope] ?? NOT_ARRANGED), ...change } };
        runtime.settings.set(KEY, next, { lane: 'local' });
    };

    const forgetFavoritePlace = (id: string) => {
        const { favoriteOrder } = normalizeArrangements(runtime.settings.get(KEY))[scope] ?? NOT_ARRANGED;
        if (favoriteOrder?.includes(id)) save({ favoriteOrder: favoriteOrder.filter(other => other !== id) });
    };

    return { scope, arrangement, save, forgetFavoritePlace };
};

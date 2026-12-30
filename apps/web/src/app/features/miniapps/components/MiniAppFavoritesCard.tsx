import { LayoutGrid } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';

import type { MiniAppTileEntry } from '../hooks/useMiniAppLauncher';
import { MiniAppTile } from './MiniAppParts';
import { ENTER, PRESS } from './motion';

export const FAVORITES_SHOWN = 7;
const CELL = 'flex w-full min-w-0 flex-col items-center gap-1.5 rounded-xl py-1';

export const FavoriteFace = ({ tile }: { tile: MiniAppTileEntry }) => (
    <>
        <MiniAppTile app={tile} image={tile.image} className="size-12 rounded-xl shadow-sm" />
        <span className="w-full truncate text-center text-micro text-foreground">{tile.name}</span>
    </>
);

export const MoreFace = () => {
    const { t } = useTranslation();
    return (
        <>
            <span
                aria-hidden="true"
                className="flex size-12 items-center justify-center rounded-xl bg-muted text-foreground"
            >
                <LayoutGrid size={20} strokeWidth={2} />
            </span>
            <span className="w-full truncate text-center text-micro text-foreground">
                {t('miniApps.favorites.more')}
            </span>
        </>
    );
};

export const MiniAppFavoritesCard = ({ tiles, onMore }: { tiles: MiniAppTileEntry[]; onMore: () => void }) => {
    const { t } = useTranslation();
    if (tiles.length === 0) return null;
    return (
        <section
            aria-labelledby="mini-app-favorites"
            className={cn('mx-4 mb-2 mt-1 rounded-2xl bg-muted/60 px-3 pb-3 pt-3.5', ENTER)}
        >
            <h2 id="mini-app-favorites" className="px-1 pb-2 text-callout font-semibold text-foreground">
                {t('miniApps.favorites.title')}
            </h2>
            <ul className="grid grid-cols-4 gap-x-1 gap-y-2" aria-labelledby="mini-app-favorites">
                {tiles.slice(0, FAVORITES_SHOWN).map(tile => (
                    <li key={tile.id} className="min-w-0">
                        <button
                            type="button"
                            data-favorite-id={tile.id}
                            aria-label={tile.name}
                            onClick={tile.onPress}
                            className={cn(CELL, PRESS)}
                        >
                            <FavoriteFace tile={tile} />
                        </button>
                    </li>
                ))}
                {tiles.length >= FAVORITES_SHOWN && (
                    <li className="min-w-0">
                        <button
                            type="button"
                            aria-label={t('miniApps.favorites.more')}
                            onClick={onMore}
                            className={cn(CELL, PRESS)}
                        >
                            <MoreFace />
                        </button>
                    </li>
                )}
            </ul>
        </section>
    );
};

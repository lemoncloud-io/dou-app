import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Switch } from '@chatic/design-system-components-mobile';

import type { MiniAppTileEntry } from '../hooks/useMiniAppLauncher';
import { FavoriteFace, FAVORITES_SHOWN, MoreFace } from './MiniAppFavoritesCard';
import { ENTER } from './motion';

interface SwitchCardProps {
    tiles: MiniAppTileEntry[];
    on: boolean;
    onChange: (on: boolean) => void;
}

export const MiniAppFavoritesSwitchCard = ({ tiles, on, onChange }: SwitchCardProps) => {
    const { t } = useTranslation();
    if (tiles.length === 0) return null;
    return (
        <section
            aria-labelledby="mini-app-favorites"
            className={cn('mx-4 mb-2 mt-1 rounded-2xl bg-muted/60 px-3 pb-3 pt-3.5', ENTER)}
        >
            <div className="flex items-center justify-between px-1 pb-2">
                <h2 id="mini-app-favorites" className="text-callout font-semibold text-foreground">
                    {t('miniApps.favorites.title')}
                </h2>
                <Switch checked={on} onCheckedChange={onChange} label={t('miniApps.arrange.favoritesSwitch')} />
            </div>
            {on ? (
                <ul className={cn('grid grid-cols-4 gap-x-1 gap-y-2', ENTER)} aria-labelledby="mini-app-favorites">
                    {tiles.slice(0, FAVORITES_SHOWN).map(tile => (
                        <li key={tile.id} className="flex min-w-0 flex-col items-center gap-1.5 py-1">
                            <FavoriteFace tile={tile} />
                        </li>
                    ))}
                    {tiles.length >= FAVORITES_SHOWN && (
                        <li aria-hidden="true" className="flex min-w-0 flex-col items-center gap-1.5 py-1">
                            <MoreFace />
                        </li>
                    )}
                </ul>
            ) : (
                <p className={cn('px-1 pb-1 text-caption text-muted-foreground', ENTER)}>
                    {t('miniApps.arrange.favoritesOff')}
                </p>
            )}
        </section>
    );
};

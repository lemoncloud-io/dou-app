import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Button } from '@chatic/design-system-components-mobile';

import type { MiniAppTileEntry } from '../hooks/useMiniAppLauncher';
import { MiniAppGridTile } from './MiniAppGridTile';
import { ENTER, enterDelay } from './motion';

interface GridProps {
    tiles: MiniAppTileEntry[];
    label: string;
    isLoading: boolean;
}

export const MiniAppGrid = ({ tiles, label, isLoading }: GridProps) => {
    const { t } = useTranslation();
    return (
        <ul
            className="grid grid-cols-3 gap-x-2 gap-y-3 px-3"
            aria-busy={isLoading || undefined}
            aria-label={isLoading ? t('miniApps.state.loading') : label}
        >
            {tiles.map(({ id, ...tile }, index) => (
                <li key={id} className={cn('min-w-0', ENTER)} style={enterDelay(index)}>
                    <MiniAppGridTile tileId={id} {...tile} />
                </li>
            ))}
            {isLoading &&
                [0, 1, 2].map(slot => (
                    <li key={slot} aria-hidden="true" className="flex flex-col items-center gap-2 py-2">
                        <span className="size-16 animate-pulse rounded-bubble bg-muted" />
                        <span className="h-3 w-14 animate-pulse rounded-full bg-muted" />
                    </li>
                ))}
        </ul>
    );
};

export const MiniAppLoadFailed = ({ onRetry }: { onRetry: () => void }) => {
    const { t } = useTranslation();
    return (
        <div className={cn('flex flex-col items-center gap-2.5 px-4 py-5 text-center', ENTER)}>
            <span className="text-callout text-muted-foreground">{t('miniApps.state.loadFailed')}</span>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                {t('miniApps.state.retry')}
            </Button>
        </div>
    );
};

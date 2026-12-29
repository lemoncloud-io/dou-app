import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';

import { useMiniAppCard } from '../hooks/useMiniAppCard';
import { MiniAppStatusChip, MiniAppTile } from './MiniAppParts';
import { POP, PRESS } from './motion';

export type MiniAppBadge = 'dou' | 'mine';

interface GridTileProps {
    tileId: string;
    name: string;
    iconSource?: string;
    badge?: MiniAppBadge;
    status?: DomainMiniApp['status'];
    disabled?: boolean;
    onPress: () => void;
}

export const MiniAppGridTile = ({ tileId, name, iconSource, badge, status, disabled, onPress }: GridTileProps) => {
    const { t } = useTranslation();
    const [failed, setFailed] = useState<string | null>(null);
    const dimmed = status !== undefined && status !== 'active';
    return (
        <button
            type="button"
            onClick={onPress}
            disabled={disabled}
            data-mini-app-id={tileId}
            className={cn(
                'group flex w-full min-w-0 flex-col items-center gap-2 rounded-[16px] px-1 py-2 disabled:active:scale-100',
                PRESS
            )}
        >
            {iconSource && failed !== iconSource ? (
                <img
                    src={iconSource}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    onError={() => setFailed(iconSource)}
                    className={cn(
                        'size-16 shrink-0 rounded-[18px] bg-muted object-cover shadow-sm duration-300 animate-in fade-in-0 motion-reduce:animate-none',
                        dimmed && 'opacity-50'
                    )}
                />
            ) : (
                <MiniAppTile
                    app={{ id: tileId, name }}
                    className={cn('size-16 rounded-[18px] text-[24px] shadow-sm', dimmed && 'opacity-50')}
                />
            )}
            <span className="flex w-full min-w-0 items-center justify-center gap-1">
                <span className={cn('truncate text-[13px]', dimmed ? 'text-description' : 'text-foreground')}>
                    {name}
                </span>
                {badge && (
                    <span
                        data-testid="mini-app-badge"
                        className={cn(
                            'inline-flex h-[18px] shrink-0 items-center rounded px-1 text-[10px] font-semibold delay-150',
                            POP,
                            badge === 'dou' ? 'bg-brand-ink text-brand-foreground' : 'bg-primary/15 text-primary'
                        )}
                    >
                        {t(`miniApps.badge.${badge}`)}
                    </span>
                )}
            </span>
            {status && <MiniAppStatusChip status={status} />}
        </button>
    );
};

export interface MiniAppShownCard {
    name: string;
    icon?: string;
}

export const MiniAppIconTile = ({
    cloudId,
    app,
    mine,
    disabled,
    onPress,
}: {
    cloudId: string;
    app: DomainMiniApp;
    mine: boolean;
    disabled?: boolean;
    onPress: (card: MiniAppShownCard) => void;
}) => {
    const card = useMiniAppCard(cloudId, app);
    return (
        <MiniAppGridTile
            tileId={app.id}
            name={card.name}
            iconSource={card.iconSource}
            badge={mine ? 'mine' : undefined}
            status={app.status}
            disabled={disabled}
            onPress={() => onPress({ name: card.name, ...(card.iconSource ? { icon: card.icon } : {}) })}
        />
    );
};

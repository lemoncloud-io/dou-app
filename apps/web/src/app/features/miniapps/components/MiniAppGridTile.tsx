import { useTranslation } from 'react-i18next';

import type { DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';

import { MiniAppStatusChip, MiniAppTile } from './MiniAppParts';
import { POP, PRESS } from './motion';

export type MiniAppBadge = 'dou' | 'mine';

interface GridTileProps {
    tileId: string;
    name: string;
    badge?: MiniAppBadge;
    status?: DomainMiniApp['status'];
    disabled?: boolean;
    onPress: () => void;
}

export const MiniAppGridTile = ({ tileId, name, badge, status, disabled, onPress }: GridTileProps) => {
    const { t } = useTranslation();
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
            <MiniAppTile
                app={{ id: tileId, name }}
                className={cn('size-16 rounded-[18px] text-[24px] shadow-sm', dimmed && 'opacity-50')}
            />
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

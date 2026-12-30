import { useTranslation } from 'react-i18next';

import type { AvatarRef, DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';

import { MiniAppStatusChip, MiniAppTile } from './MiniAppParts';
import { POP, PRESS } from './motion';

export type MiniAppBadge = 'dou' | 'mine';

interface GridTileProps {
    tileId: string;
    name: string;
    badge?: MiniAppBadge;
    image?: AvatarRef;
    status?: DomainMiniApp['status'];
    disabled?: boolean;
    describedBy?: string;
    roleDescription?: string;
    onPress?: () => void;
}

export const MiniAppGridTile = ({
    tileId,
    name,
    badge,
    image,
    status,
    disabled,
    describedBy,
    roleDescription,
    onPress,
}: GridTileProps) => {
    const { t } = useTranslation();
    const dimmed = status !== undefined && status !== 'active';
    return (
        <button
            type="button"
            onClick={onPress}
            disabled={disabled}
            data-mini-app-id={tileId}
            aria-describedby={describedBy}
            aria-roledescription={roleDescription}
            className={cn(
                'group flex w-full min-w-0 flex-col items-center gap-2 rounded-2xl px-1 py-2 disabled:active:scale-100',
                PRESS
            )}
        >
            <MiniAppTile
                app={{ id: tileId, name }}
                image={image}
                className={cn('size-16 rounded-bubble text-display shadow-sm', dimmed && 'opacity-50')}
            />
            <span className="flex w-full min-w-0 items-center justify-center gap-1">
                <span className={cn('truncate text-caption', dimmed ? 'text-muted-foreground' : 'text-foreground')}>
                    {name}
                </span>
                {badge && (
                    <span
                        data-testid="mini-app-badge"
                        className={cn(
                            'inline-flex h-[18px] shrink-0 items-center rounded px-1 text-micro font-semibold delay-150',
                            POP,
                            badge === 'dou' ? 'bg-brand text-brand-foreground' : 'bg-primary/15 text-primary'
                        )}
                    >
                        {t(`miniApps.badge.${badge}`)}
                    </span>
                )}
            </span>
            {status && <MiniAppStatusChip status={status} inactiveKey="miniApps.chip.private" />}
        </button>
    );
};

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';

import { useMiniAppCard } from '../hooks/useMiniAppCard';
import { MiniAppStatusChip, MiniAppTile, hostOf } from './MiniAppParts';

export const MiniAppCardRow = ({
    cloudId,
    app,
    onPress,
}: {
    cloudId: string;
    app: DomainMiniApp;
    onPress: () => void;
}) => {
    const { t } = useTranslation();
    const card = useMiniAppCard(cloudId, app);
    return (
        <button
            type="button"
            onClick={onPress}
            data-mini-app-id={app.id}
            className="flex w-full items-start gap-3 px-4 py-2.5 text-left active:bg-muted/50"
        >
            <MiniAppIcon id={app.id} name={card.name} source={card.iconSource} />
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="flex min-w-0 items-center gap-1.5">
                    <MiniAppStatusChip status={app.status} />
                    <span
                        className={cn(
                            'truncate text-[16px]',
                            app.status === 'active' ? 'text-foreground' : 'text-description'
                        )}
                    >
                        {card.name}
                    </span>
                </span>
                <span className="truncate text-[13px] text-description">{hostOf(app.url)}</span>
                {card.description && (
                    <span className="line-clamp-2 break-words text-[13px] leading-[1.4] text-description">
                        {card.description}
                    </span>
                )}
                {card.permissions.length > 0 && (
                    <span data-testid="mini-app-capabilities" className="truncate text-[12px] text-description">
                        {t('miniApps.capability.label', {
                            list: card.permissions.map(name => t(`miniApps.capability.${name}`)).join(' · '),
                        })}
                    </span>
                )}
            </span>
        </button>
    );
};

const MiniAppIcon = ({ id, name, source }: { id: string; name: string; source?: string }) => {
    const [failed, setFailed] = useState<string | null>(null);
    if (!source || failed === source) return <MiniAppTile app={{ id, name }} />;
    return (
        <img
            src={source}
            alt=""
            aria-hidden="true"
            decoding="async"
            onError={() => setFailed(source)}
            className="size-11 shrink-0 rounded-[12px] bg-muted object-cover"
        />
    );
};

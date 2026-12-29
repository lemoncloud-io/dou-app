import type { DomainMiniApp } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';

import { MiniAppStatusChip, MiniAppTile, hostOf } from './MiniAppParts';

export const MiniAppCardRow = ({ app, onPress }: { app: DomainMiniApp; onPress: () => void }) => {
    return (
        <button
            type="button"
            onClick={onPress}
            data-mini-app-id={app.id}
            className="flex w-full items-start gap-3 px-4 py-2.5 text-left active:bg-muted/50"
        >
            <MiniAppTile app={app} />
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="flex min-w-0 items-center gap-1.5">
                    <MiniAppStatusChip status={app.status} />
                    <span
                        className={cn(
                            'truncate text-body',
                            app.status === 'active' ? 'text-foreground' : 'text-muted-foreground'
                        )}
                    >
                        {app.name}
                    </span>
                </span>
                <span className="truncate text-caption text-muted-foreground">{hostOf(app.url)}</span>
            </span>
        </button>
    );
};

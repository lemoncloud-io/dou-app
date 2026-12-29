import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';

import { permissionCopyKey } from '../lib/permissionCopy';
import type { PermissionKind } from '../lib/permissionDecision';
import { turnOnPermission } from '../lib/permissionGate';
import { usePermissionStatus } from '../hooks/usePermissionStatus';
import type { PermissionAlternative } from '../stores/usePermissionStore';

export interface PermissionNoticeProps {
    kind: PermissionKind;
    className?: string;
    alternative?: PermissionAlternative;
}

export const PermissionNotice = ({ kind, className, alternative }: PermissionNoticeProps) => {
    const { t } = useTranslation();
    const { status } = usePermissionStatus(kind);
    const asks = status === 'DENIED';
    const canAct = asks || runtime.appShell.systemSettings !== null;

    return (
        <div
            role="note"
            data-testid="permission-notice"
            className={cn('flex flex-col items-start gap-0.5 rounded-tile bg-muted p-3.5', className)}
        >
            <p className="text-callout font-semibold text-foreground">{t(permissionCopyKey(kind, 'offTitle'))}</p>
            <p className="text-footnote leading-[1.5] text-label">{t(permissionCopyKey(kind, 'reason'))}</p>
            {canAct && (
                <button
                    type="button"
                    onClick={() => void turnOnPermission(kind, alternative)}
                    className="mt-1 min-h-8 text-footnote font-semibold text-point-blue"
                >
                    {t(asks ? 'permissions.actions.allow' : 'permissions.actions.openSettings')}
                </button>
            )}
        </div>
    );
};

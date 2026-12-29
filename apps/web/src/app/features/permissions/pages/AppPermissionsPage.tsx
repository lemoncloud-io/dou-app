import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { useShellSupports } from '../../../bridge/shellCapabilities';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { usePermissionStatus } from '../hooks/usePermissionStatus';
import { permissionCopyKey } from '../lib/permissionCopy';
import { PERMISSION_KINDS, type KnownPermissionStatus, type PermissionKind } from '../lib/permissionDecision';
import { turnOnPermission } from '../lib/permissionGate';

const statusKey = (status: KnownPermissionStatus | null | undefined, isOff: boolean): string | null => {
    if (isOff) return 'permissions.status.off';
    switch (status) {
        case 'GRANTED':
            return 'permissions.status.granted';
        case 'LIMITED':
            return 'permissions.status.limited';
        case 'DENIED':
            return 'permissions.status.notAsked';
        case 'UNAVAILABLE':
            return 'permissions.status.unavailable';
        default:
            return null;
    }
};

const PermissionRow = ({ kind }: { kind: PermissionKind }) => {
    const { t } = useTranslation();
    const { status, isOff } = usePermissionStatus(kind);
    const label = statusKey(status, isOff);
    return (
        <ListRow
            title={t(permissionCopyKey(kind, 'name'))}
            subtitle={t(permissionCopyKey(kind, 'use'))}
            wrapSubtitle
            onClick={
                status === 'UNAVAILABLE'
                    ? undefined
                    : () => void turnOnPermission(kind, { label: t('permissions.alternatives.later') })
            }
            trailing={
                <span className="flex shrink-0 items-center gap-1">
                    <span
                        className={
                            isOff
                                ? 'text-footnote font-semibold text-foreground'
                                : 'text-footnote text-muted-foreground'
                        }
                    >
                        {label && t(label)}
                    </span>
                    <IconChevronRight className="size-[18px] text-muted-foreground" />
                </span>
            }
        />
    );
};

export const AppPermissionsPage = () => {
    const { t } = useTranslation();
    const canRead = useShellSupports('GetPermissionStatus');
    if (!canRead) return <Navigate to={ROUTES.mypage.settings.root} replace />;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('permissions.page.title')} />
            </div>
            <div className="flex flex-col gap-[18px] px-4 pb-8 pt-4">
                <MenuCard>
                    {PERMISSION_KINDS.map(kind => (
                        <PermissionRow key={kind} kind={kind} />
                    ))}
                </MenuCard>
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};

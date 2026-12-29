import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Badge } from '@chatic/design-system-primitives/components/ui/badge';

import type { CloudGrantView } from '../lib/cloudGrants';
import { grantEndedAt, grantLastUsedText, grantRemainingText } from '../lib/grantTimes';

const STATUS_VARIANT: Record<CloudGrantView['status'], 'default' | 'secondary' | 'outline'> = {
    active: 'default',
    expired: 'secondary',
    revoked: 'outline',
};

interface GrantKeyItemProps {
    grant: CloudGrantView;
    holderName?: string;
    access?: { createText: string; lines: string[] };
    onEdit?: () => void;
    onRevoke?: () => void;
}

export const GrantKeyItem = ({ grant, holderName, access, onEdit, onRevoke }: GrantKeyItemProps) => {
    const { t, i18n } = useTranslation();
    const isActive = grant.status === 'active';
    const remaining = grantRemainingText(grant);
    const lastUsed = grantLastUsedText(grant);
    const endedAt = grantEndedAt(grant);
    const endedText = endedAt ? new Date(endedAt).toLocaleDateString(i18n.language) : '-';
    const fields = [
        holderName ? [t('mypage.cloudManage.keys.field.holder'), holderName] : undefined,
        isActive
            ? [t('mypage.cloudManage.keys.field.remaining'), t(remaining.key, { count: remaining.count })]
            : undefined,
        isActive
            ? [t('mypage.cloudManage.keys.field.lastUsed'), t(lastUsed.key, { count: lastUsed.count })]
            : undefined,
        isActive ? undefined : [t('mypage.cloudManage.keys.field.endedAt'), endedText],
        access && isActive ? [t('mypage.cloudManage.keys.field.createApps'), access.createText] : undefined,
        access && isActive ? [t('mypage.cloudManage.keys.field.apps'), access.lines.join('\n')] : undefined,
        grant.issuedByRole === 'admin'
            ? [t('mypage.cloudManage.keys.field.issuedBy'), t('mypage.cloudManage.keys.byAdmin')]
            : undefined,
    ].filter((field): field is string[] => !!field);

    return (
        <div className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
                <span
                    className={cn(
                        'min-w-0 break-words text-callout font-medium',
                        isActive ? 'text-foreground' : 'text-muted-foreground'
                    )}
                >
                    {grant.name ?? t('mypage.cloudManage.keys.unnamed')}
                </span>
                <Badge variant={STATUS_VARIANT[grant.status]} className="shrink-0 font-medium">
                    {t(`mypage.cloudManage.keys.status.${grant.status}`)}
                </Badge>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-footnote leading-5">
                {fields.map(([label, value]) => (
                    <div key={label} className="contents">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="whitespace-pre-line break-words text-foreground">{value}</dd>
                    </div>
                ))}
            </dl>
            {(onEdit || onRevoke) && (
                <div className="flex justify-end gap-4">
                    {onEdit && (
                        <button className="text-footnote leading-5 text-primary" onClick={onEdit}>
                            {t('mypage.cloudManage.keys.edit.title')}
                        </button>
                    )}
                    {onRevoke && (
                        <button className="text-footnote leading-5 text-destructive" onClick={onRevoke}>
                            {t('mypage.cloudManage.keys.revoke')}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

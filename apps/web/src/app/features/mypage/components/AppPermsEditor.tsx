import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Switch } from '@chatic/design-system-primitives/components/ui/switch';

import {
    ALL_ACCESS,
    APP_PERMS,
    type AppPerm,
    type CloudApp,
    type GrantAccess,
    type GrantAppPerm,
    isAllApps,
} from '../lib/cloudGrants';

interface AppPermsEditorProps {
    apps: CloudApp[];
    holderId: string;
    holderName?: string;
    holderIsOwner: boolean;
    value: GrantAccess;
    onChange: (next: GrantAccess) => void;
}

const togglePerm = (perms: AppPerm[], perm: AppPerm): AppPerm[] =>
    perms.includes(perm)
        ? perm === 'read'
            ? []
            : perms.filter(item => item !== perm)
        : APP_PERMS.filter(item => item === perm || item === 'read' || perms.includes(item));

export const AppPermsEditor = ({ apps, holderId, holderName, holderIsOwner, value, onChange }: AppPermsEditorProps) => {
    const { t } = useTranslation();
    const permsOf = (name: string): AppPerm[] => value.apps.find(row => row.app === name)?.perms ?? [];
    const granted = value.apps.filter(row => row.perms.length > 0).length;

    const setPerms = (name: string, perms: AppPerm[]) => {
        const rest = value.apps.filter(row => row.app !== name);
        const apps: GrantAppPerm[] = perms.length ? [...rest, { app: name, perms }] : rest;
        onChange({ ...value, apps });
    };

    if (holderIsOwner) {
        return (
            <p className="rounded-lg bg-muted px-3 py-3 text-sm text-foreground">
                {t('mypage.cloudManage.keys.access.ownerAll')}
            </p>
        );
    }

    const allApps = isAllApps(value.apps);
    const allSwitch = (
        <label className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-3">
            <span className="flex min-w-0 flex-col">
                <span className="text-[15px] text-foreground">{t('mypage.cloudManage.keys.access.allApps')}</span>
                <span className="text-xs text-muted-foreground">{t('mypage.cloudManage.keys.access.allAppsHint')}</span>
            </span>
            <Switch
                checked={allApps}
                onCheckedChange={checked => onChange(checked ? ALL_ACCESS : { canCreateApps: false, apps: [] })}
                aria-label={t('mypage.cloudManage.keys.access.allApps')}
            />
        </label>
    );

    if (allApps) return <div className="flex flex-col gap-4">{allSwitch}</div>;

    return (
        <div className="flex flex-col gap-4">
            {allSwitch}
            <label className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-3">
                <span className="flex min-w-0 flex-col">
                    <span className="text-[15px] text-foreground">
                        {t('mypage.cloudManage.keys.access.createApps')}
                    </span>
                    <span className="text-xs text-muted-foreground">
                        {t('mypage.cloudManage.keys.access.createAppsHint')}
                    </span>
                </span>
                <Switch
                    checked={value.canCreateApps}
                    onCheckedChange={checked => onChange({ ...value, canCreateApps: checked })}
                    aria-label={t('mypage.cloudManage.keys.access.createApps')}
                />
            </label>
            <div className="flex flex-col gap-2">
                <span className="text-sm text-description">
                    {t('mypage.cloudManage.keys.access.perApp', { count: granted })}
                </span>
                <p className="text-xs text-muted-foreground">{t('mypage.cloudManage.keys.access.deleteSoon')}</p>
                {apps.length === 0 && (
                    <p className="text-sm text-muted-foreground">{t('mypage.cloudManage.keys.access.noApps')}</p>
                )}
                {apps.map(item => {
                    const isMine = item.ownerId === holderId;
                    const perms = permsOf(item.name);
                    return (
                        <div key={item.name} className="flex flex-col gap-2 rounded-lg border border-border px-3 py-3">
                            <span className="flex items-baseline justify-between gap-2">
                                <span className="min-w-0 break-all font-mono text-[14px] text-foreground">
                                    {item.name}
                                </span>
                                {isMine && (
                                    <span className="shrink-0 text-xs text-primary">
                                        {holderName
                                            ? t('mypage.cloudManage.keys.apps.owner', { name: holderName })
                                            : t('mypage.cloudManage.keys.access.owned', { name: '' })}
                                    </span>
                                )}
                            </span>
                            <div className="flex flex-wrap gap-2">
                                {APP_PERMS.map(perm => (
                                    <button
                                        key={perm}
                                        type="button"
                                        aria-pressed={perms.includes(perm)}
                                        onClick={() => setPerms(item.name, togglePerm(perms, perm))}
                                        className={cn(
                                            'rounded-full border px-3 py-1.5 text-[13px] transition-colors disabled:opacity-40',
                                            perms.includes(perm)
                                                ? 'border-primary bg-accent/10 text-foreground'
                                                : 'border-border text-muted-foreground active:bg-muted'
                                        )}
                                    >
                                        {t(`mypage.cloudManage.keys.perm.${perm}`)}
                                    </button>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export const accessLines = (
    t: (key: string, opts?: Record<string, unknown>) => string,
    apps: CloudApp[],
    holderId: string,
    holderIsOwner: boolean,
    access: { canCreateApps?: boolean; apps?: GrantAppPerm[] },
    holderName = ''
): { createText: string; lines: string[] } => {
    if (holderIsOwner) {
        return {
            createText: t('mypage.cloudManage.keys.access.yes'),
            lines: [t('mypage.cloudManage.keys.access.ownerAllShort')],
        };
    }
    if (isAllApps(access.apps)) {
        return {
            createText: t('mypage.cloudManage.keys.access.yes'),
            lines: [t('mypage.cloudManage.keys.access.allAppsShort')],
        };
    }
    const ownedNames = apps.filter(item => item.ownerId === holderId).map(item => item.name);
    const lines = (access.apps ?? []).map(
        row =>
            `${row.app}${ownedNames.includes(row.app) ? ` (${t('mypage.cloudManage.keys.access.owned', { name: holderName })})` : ''} · ${row.perms
                .map(perm => t(`mypage.cloudManage.keys.perm.${perm}`))
                .join(', ')}`
    );
    return {
        createText: t(
            access.canCreateApps ? 'mypage.cloudManage.keys.access.yes' : 'mypage.cloudManage.keys.access.no'
        ),
        lines: lines.length ? lines : [t('mypage.cloudManage.keys.access.none')],
    };
};

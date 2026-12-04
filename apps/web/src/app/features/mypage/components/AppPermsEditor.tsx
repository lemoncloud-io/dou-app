import { useTranslation } from 'react-i18next';

import { Switch } from '@chatic/design-system-primitives/components/ui/switch';

import { ALL_ACCESS, type GrantAccess, isAllApps } from '../lib/cloudGrants';

interface AppPermsEditorProps {
    holderIsOwner: boolean;
    value: GrantAccess;
    onChange: (next: GrantAccess) => void;
}

interface SwitchRowProps {
    label: string;
    hint: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
}

const SwitchRow = ({ label, hint, checked, onCheckedChange }: SwitchRowProps) => (
    <label className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-3">
        <span className="flex min-w-0 flex-col">
            <span className="text-[15px] text-foreground">{label}</span>
            <span className="text-xs text-muted-foreground">{hint}</span>
        </span>
        <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} />
    </label>
);

export const AppPermsEditor = ({ holderIsOwner, value, onChange }: AppPermsEditorProps) => {
    const { t } = useTranslation();

    if (holderIsOwner) {
        return (
            <p className="rounded-lg bg-muted px-3 py-3 text-sm text-foreground">
                {t('mypage.cloudManage.keys.access.ownerAll')}
            </p>
        );
    }

    const allApps = isAllApps(value.apps);
    return (
        <div className="flex flex-col gap-4">
            <SwitchRow
                label={t('mypage.cloudManage.keys.access.allApps')}
                hint={t('mypage.cloudManage.keys.access.allAppsHint')}
                checked={allApps}
                onCheckedChange={checked => onChange(checked ? ALL_ACCESS : { canCreateApps: false, apps: [] })}
            />
            {!allApps && (
                <SwitchRow
                    label={t('mypage.cloudManage.keys.access.createApps')}
                    hint={t('mypage.cloudManage.keys.access.createAppsHint')}
                    checked={value.canCreateApps}
                    onCheckedChange={checked => onChange({ ...value, canCreateApps: checked })}
                />
            )}
        </div>
    );
};

export const accessLines = (
    t: (key: string, opts?: Record<string, unknown>) => string,
    holderIsOwner: boolean,
    access: Partial<GrantAccess>
): { createText: string; lines: string[] } => {
    if (holderIsOwner || isAllApps(access.apps)) {
        const allKey = holderIsOwner ? 'ownerAllShort' : 'allAppsShort';
        return {
            createText: t('mypage.cloudManage.keys.access.yes'),
            lines: [t(`mypage.cloudManage.keys.access.${allKey}`)],
        };
    }
    const lines = (access.apps ?? []).map(
        row => `${row.app} · ${row.perms.map(perm => t(`mypage.cloudManage.keys.perm.${perm}`)).join(', ')}`
    );
    return {
        createText: t(
            access.canCreateApps ? 'mypage.cloudManage.keys.access.yes' : 'mypage.cloudManage.keys.access.no'
        ),
        lines: lines.length ? lines : [t('mypage.cloudManage.keys.access.none')],
    };
};

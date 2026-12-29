import { useTranslation } from 'react-i18next';

import { Switch } from '@chatic/design-system-primitives/components/ui/switch';

import { ALL_ACCESS, appAccessLine, EMPTY_ACCESS, type GrantAccess, isAllApps } from '../lib/cloudGrants';

interface AppPermsEditorProps {
    holderIsOwner: boolean;
    value: GrantAccess;
    onChange: (next: GrantAccess) => void;
    savedAccess?: GrantAccess;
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
            <span className="text-callout text-foreground">{label}</span>
            <span className="text-tiny leading-4 text-muted-foreground">{hint}</span>
        </span>
        <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} />
    </label>
);

export const AppPermsEditor = ({ holderIsOwner, value, onChange, savedAccess }: AppPermsEditorProps) => {
    const { t } = useTranslation();

    if (holderIsOwner) {
        return (
            <p className="rounded-lg bg-muted px-3 py-3 text-footnote leading-5 text-foreground">
                {t('mypage.cloudManage.keys.access.ownerAll')}
            </p>
        );
    }

    const allApps = isAllApps(value.apps);
    const offAccess = savedAccess && !isAllApps(savedAccess.apps) ? savedAccess : EMPTY_ACCESS;
    return (
        <div className="flex flex-col gap-4">
            <SwitchRow
                label={t('mypage.cloudManage.keys.access.allApps')}
                hint={t('mypage.cloudManage.keys.access.allAppsHint')}
                checked={allApps}
                onCheckedChange={checked => onChange(checked ? ALL_ACCESS : offAccess)}
            />
            {!allApps && (
                <SwitchRow
                    label={t('mypage.cloudManage.keys.access.createApps')}
                    hint={t('mypage.cloudManage.keys.access.createAppsHint')}
                    checked={value.canCreateApps}
                    onCheckedChange={checked => onChange({ ...value, canCreateApps: checked })}
                />
            )}
            {!allApps && value.apps.length > 0 && (
                <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-3">
                    <span className="text-tiny leading-4 text-muted-foreground">
                        {t('mypage.cloudManage.keys.access.existingApps')}
                    </span>
                    {value.apps.map(row => (
                        <span key={row.app} className="break-words text-footnote leading-5 text-foreground">
                            {appAccessLine(t, row)}
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
};

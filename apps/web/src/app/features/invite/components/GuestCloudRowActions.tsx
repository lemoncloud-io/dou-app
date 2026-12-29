import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudSave } from '../hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestCloudLoginSheet } from './GuestCloudLoginSheet';
import { InfoHint } from './InfoHint';

const NOTICE: Partial<Record<string, { key: string; variant?: 'destructive' }>> = {
    saved: { key: 'guestCloud.autoSave.saved' },
    conflict: { key: 'guestCloud.save.row.blocked' },
    retry: { key: 'guestCloud.autoSave.failed', variant: 'destructive' },
};

interface GuestCloudRowActionsProps {
    cloudId: string;
    cloudName?: string;
}

export const GuestCloudRowActions = ({ cloudId, cloudName }: GuestCloudRowActionsProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const accountId = useSignedInAccountId();
    const { enabled, save, candidates } = useGuestCloudSave();
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);
    const [saving, setSaving] = useState(false);
    const [loginOpen, setLoginOpen] = useState(false);

    const saveNow = async () => {
        setSaving(true);
        try {
            const [result] = await save([cloudId]);
            const notice = result ? NOTICE[result.outcome] : undefined;
            if (notice) toast({ title: t(notice.key), variant: notice.variant });
            if (candidates.some(c => c.id !== cloudId)) setSheetOpen(true);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex shrink-0 items-center gap-1 pr-2">
            <InfoHint label={t('guestCloud.kind.infoLabel')} text={t('guestCloud.kind.deviceOnlyInfo')} />
            {enabled && (
                <button
                    type="button"
                    disabled={saving}
                    data-testid={`guest-cloud-save-${cloudId}`}
                    onClick={() => (accountId ? void saveNow() : setLoginOpen(true))}
                    className="rounded-full border border-input-border px-3 py-1 text-caption font-medium text-foreground disabled:opacity-50"
                >
                    {t('guestCloud.list.save')}
                </button>
            )}
            {loginOpen && (
                <GuestCloudLoginSheet cloudId={cloudId} cloudName={cloudName} onClose={() => setLoginOpen(false)} />
            )}
        </div>
    );
};

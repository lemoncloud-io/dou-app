import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import { BottomSheet } from '@chatic/design-system-patterns-mobile';
import { Checkbox } from '@chatic/design-system-primitives/components/ui/checkbox';
import type { runtime } from '@chatic/runtime-react';

import { InfoHint } from './InfoHint';

type Candidate = runtime.session.GuestSaveCandidate;
type Result = runtime.session.GuestSaveResult;

interface GuestCloudSaveSheetProps {
    candidates: readonly Candidate[];
    save: (ids: readonly string[]) => Promise<Result[]>;
    onClose: () => void;
}

const ROW_LABEL: Record<runtime.session.GuestSaveOutcome, string> = {
    saved: 'guestCloud.save.row.saved',
    conflict: 'guestCloud.save.row.blocked',
    hidden: '',
    retry: 'guestCloud.save.row.retry',
};

export const GuestCloudSaveSheet = ({ candidates, save, onClose }: GuestCloudSaveSheetProps) => {
    const { t } = useTranslation();
    const [rows] = useState(candidates);
    const [checked, setChecked] = useState(() => new Set(candidates.filter(c => c.checked).map(c => c.id)));
    const [results, setResults] = useState<Record<string, Result>>({});
    const [saving, setSaving] = useState(false);

    const finished = Object.values(results);
    const done = finished.filter(r => r.outcome === 'saved').length;
    const retryIds = finished.filter(r => r.outcome === 'retry').map(r => r.id);
    const partial = finished.length > 0 && done < finished.length;

    const run = async (ids: readonly string[]) => {
        setSaving(true);
        try {
            const next = await save(ids);
            const merged = { ...results, ...Object.fromEntries(next.map(r => [r.id, r])) };
            setResults(merged);
            if (Object.values(merged).every(r => r.outcome === 'saved')) onClose();
        } finally {
            setSaving(false);
        }
    };

    const visible = rows.filter(row => results[row.id]?.outcome !== 'hidden');

    return (
        <BottomSheet
            open
            onOpenChange={value => !value && onClose()}
            title={
                partial ? t('guestCloud.save.partial', { total: finished.length, done }) : t('guestCloud.save.title')
            }
            description={t('guestCloud.save.description')}
            onClose={onClose}
            closeLabel={t('common.close')}
            footer={
                <div className="flex gap-2 px-4 pb-4 pt-5">
                    <Button variant="outline" size="lg" fullWidth onClick={onClose} disabled={saving}>
                        {t(partial ? 'common.close' : 'guestCloud.save.later')}
                    </Button>
                    {partial ? (
                        retryIds.length > 0 && (
                            <Button size="lg" fullWidth loading={saving} onClick={() => void run(retryIds)}>
                                {t('guestCloud.save.retry', { count: retryIds.length })}
                            </Button>
                        )
                    ) : (
                        <Button
                            size="lg"
                            fullWidth
                            loading={saving}
                            disabled={checked.size === 0}
                            onClick={() => void run(rows.filter(r => checked.has(r.id)).map(r => r.id))}
                        >
                            {t('guestCloud.save.confirm')}
                        </Button>
                    )}
                </div>
            }
        >
            <div className="flex flex-col gap-3 px-4 pt-2">
                <p className="break-keep text-[14px] leading-[1.45] text-description">
                    {t('guestCloud.save.description')}
                </p>
                <ul className="flex flex-col divide-y divide-input-border" data-testid="guest-cloud-save-list">
                    {visible.map(row => {
                        const outcome = results[row.id]?.outcome;
                        return (
                            <li key={row.id} className="flex min-h-[52px] items-center gap-3 py-2">
                                {outcome === undefined && (
                                    <Checkbox
                                        aria-label={row.name ?? row.id}
                                        checked={checked.has(row.id)}
                                        onCheckedChange={value =>
                                            setChecked(current => {
                                                const next = new Set(current);
                                                if (value === true) next.add(row.id);
                                                else next.delete(row.id);
                                                return next;
                                            })
                                        }
                                    />
                                )}
                                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-foreground">
                                    {row.name || row.id}
                                </span>
                                {outcome && ROW_LABEL[outcome] && (
                                    <span className="flex items-center text-[13px] text-description">
                                        {t(ROW_LABEL[outcome])}
                                        {outcome === 'conflict' && (
                                            <InfoHint
                                                label={t('guestCloud.kind.infoLabel')}
                                                text={t('guestCloud.kind.blockedInfo')}
                                            />
                                        )}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </div>
        </BottomSheet>
    );
};

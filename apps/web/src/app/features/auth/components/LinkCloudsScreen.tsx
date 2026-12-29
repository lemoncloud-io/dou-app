import { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge, Button, Checkbox, CloudAvatar } from '@chatic/design-system-components-mobile';
import { cn } from '@chatic/design-system-primitives';
import { ScreenLayout } from '@chatic/design-system-patterns-mobile';
import type { runtime } from '@chatic/runtime-react';

type Candidate = runtime.session.GuestSaveCandidate;
type Result = runtime.session.GuestSaveResult;
type Outcome = runtime.session.GuestSaveOutcome;

export interface LinkCloudsScreenProps {
    candidates: readonly Candidate[];
    save: (ids: readonly string[]) => Promise<Result[]>;
    justSignedIn: boolean;
    onClose: () => void;
}

const ROW_STATUS: Record<Outcome, string> = {
    saved: 'linkClouds.row.moved',
    conflict: 'linkClouds.row.blocked',
    hidden: '',
    retry: 'linkClouds.row.retry',
};

export const LinkCloudsScreen = ({ candidates, save, justSignedIn, onClose }: LinkCloudsScreenProps) => {
    const { t } = useTranslation();
    const titleId = useId();
    const [rows] = useState(candidates);
    const [checked, setChecked] = useState(() => new Set(candidates.filter(c => c.checked).map(c => c.id)));
    const [results, setResults] = useState<Record<string, Result>>({});
    const [moving, setMoving] = useState(false);

    const finished = Object.values(results);
    const moved = finished.filter(r => r.outcome === 'saved').length;
    const retryIds = finished.filter(r => r.outcome === 'retry').map(r => r.id);
    const partial = finished.length > 0 && moved < finished.length;
    const visible = rows.filter(row => results[row.id]?.outcome !== 'hidden');
    const selected = rows.filter(row => checked.has(row.id) && !results[row.id]).map(row => row.id);

    const run = async (ids: readonly string[]) => {
        setMoving(true);
        try {
            const next = await save(ids);
            const merged = { ...results, ...Object.fromEntries(next.map(r => [r.id, r])) };
            setResults(merged);
            if (Object.values(merged).every(r => r.outcome === 'saved')) onClose();
        } finally {
            setMoving(false);
        }
    };

    const closeOnEscape = useCallback(
        (node: HTMLDivElement | null) => {
            if (!node) return;
            const onKeyDown = (event: KeyboardEvent) => {
                if (event.key !== 'Escape' || event.defaultPrevented || moving) return;
                onClose();
            };
            document.addEventListener('keydown', onKeyDown);
            return () => document.removeEventListener('keydown', onKeyDown);
        },
        [moving, onClose]
    );

    const toggle = (id: string, value: boolean) =>
        setChecked(current => {
            const next = new Set(current);
            if (value) next.add(id);
            else next.delete(id);
            return next;
        });

    const footer = (
        <div className="flex flex-col gap-2 px-6 pb-4 pt-3">
            {partial ? (
                retryIds.length > 0 && (
                    <Button size="lg" fullWidth loading={moving} onClick={() => void run(retryIds)}>
                        {t('linkClouds.retry', { count: retryIds.length })}
                    </Button>
                )
            ) : (
                <Button
                    size="lg"
                    fullWidth
                    loading={moving}
                    disabled={selected.length === 0}
                    onClick={() => void run(selected)}
                >
                    {t('linkClouds.move', { count: selected.length })}
                </Button>
            )}
            <Button variant="outline" size="lg" fullWidth disabled={moving} onClick={onClose}>
                {t(partial ? 'common.close' : 'linkClouds.later')}
            </Button>
        </div>
    );

    return (
        <div
            ref={closeOnEscape}
            role="dialog"
            aria-modal="true"
            data-state="open"
            aria-labelledby={titleId}
            className="fixed inset-0 z-50 bg-background"
            data-testid="link-clouds-screen"
        >
            <ScreenLayout footer={footer}>
                <div className="flex flex-col gap-3 px-6 pt-[calc(var(--safe-top,0px)+3rem)]">
                    {justSignedIn && (
                        <Badge tone="accent" className="self-start px-2.5 py-1 text-caption">
                            {t('linkClouds.signedIn')}
                        </Badge>
                    )}
                    <h1 id={titleId} className="break-keep text-display font-bold leading-[33px] text-foreground">
                        {partial
                            ? t('linkClouds.partial', { total: finished.length, done: moved })
                            : t('linkClouds.title')}
                    </h1>
                    <p className="break-keep text-callout leading-[23px] text-muted-foreground">
                        {t('linkClouds.description')}
                    </p>
                </div>

                <ul className="flex flex-col gap-2.5 px-6 pb-6 pt-7" data-testid="link-clouds-list">
                    {visible.map(row => {
                        const outcome = results[row.id]?.outcome;
                        const name = row.name || row.id;
                        const blocked = outcome === 'conflict';
                        return (
                            <li
                                key={row.id}
                                className={cn(
                                    'flex items-center gap-3 rounded-2xl border border-border px-4 py-3',
                                    blocked && 'bg-muted'
                                )}
                            >
                                <CloudAvatar name={name} size="md" />
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="truncate text-body font-medium text-foreground">{name}</span>
                                    <span
                                        className={cn(
                                            'break-keep text-caption leading-[19px]',
                                            blocked ? 'text-destructive' : 'text-muted-foreground'
                                        )}
                                    >
                                        {blocked
                                            ? t('linkClouds.blockedReason')
                                            : t(outcome ? ROW_STATUS[outcome] : 'linkClouds.row.deviceOnly')}
                                    </span>
                                </div>
                                {outcome === undefined && (
                                    <Checkbox
                                        tone="ink"
                                        label={t('linkClouds.rowLabel', { name })}
                                        checked={checked.has(row.id)}
                                        disabled={moving}
                                        onCheckedChange={value => toggle(row.id, value)}
                                    />
                                )}
                            </li>
                        );
                    })}
                </ul>
            </ScreenLayout>
        </div>
    );
};

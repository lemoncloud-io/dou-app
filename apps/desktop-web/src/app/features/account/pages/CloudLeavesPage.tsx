import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, toast } from '@chatic/design-system-primitives';
import { formatShortDate } from '@chatic/format/locale-date';

import { runtime } from '@chatic/runtime-react';
import type { CloudLeaveView } from '@lemoncloud/chatic-backend-api';
import { SettingsActionRow, SettingsRowGroup } from '@chatic/design-system-components-desktop';

import {
    PageShell,
    membershipCauseKey,
    toastFailure,
    useCloudMembership,
    useCloudSessionCatalog,
    useCloudSwitchFlow,
    useIsActiveCloudOwner,
} from '../../../shared';

const cloudLeavesKey = (cloudId: string) => ['cloud', 'leaves', cloudId] as const;

export const canLift = (row: Pick<CloudLeaveView, 'status' | 'rejoinedAt'>): boolean =>
    row.status === 'banned' && !row.rejoinedAt;

export const CloudLeavesPage = () => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const { cloudId } = useParams<{ cloudId: string }>();
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const { cloud: cloudRepository } = runtime.data.useRuntimeRepositories();
    const { lift } = useCloudMembership();
    const { switchCloud, isSwitching } = useCloudSwitchFlow();
    const isOwner = useIsActiveCloudOwner();
    const { clouds } = useCloudSessionCatalog();
    const parentName = useMemo(() => clouds.find(row => row.id === cloudId)?.name ?? cloudId ?? '', [clouds, cloudId]);

    const isActive = !!cloudId && cloudId === selectedCloudId;
    const leaves = useQuery({
        queryKey: cloudLeavesKey(cloudId ?? ''),
        queryFn: () => cloudRepository.listCloudLeaves(),
        enabled: isActive && isOwner,
        retry: false,
        refetchOnWindowFocus: false,
    });

    const lifting = useMutation({
        mutationFn: (row: CloudLeaveView) => lift(cloudId ?? '', row.userId),
        onSuccess: (_result, row) => {
            toast({ description: t('cloud.leaves.lifted', { name: row.user$?.name ?? row.userId }) });
            void queryClient.invalidateQueries({ queryKey: cloudLeavesKey(cloudId ?? '') });
        },
        onError: error => toastFailure(t('cloud.leaves.liftFailed'), error, { detail: t(membershipCauseKey(error)) }),
    });

    const describe = (row: CloudLeaveView): string => {
        const ended = t(row.status === 'banned' ? 'cloud.leaves.removedOn' : 'cloud.leaves.leftOn', {
            date: formatShortDate(row.leftAt),
        });
        if (!row.rejoinedAt) return ended;
        const back = t(row.rejoinedVia === 'lift' ? 'cloud.leaves.backByLift' : 'cloud.leaves.backByInvite', {
            date: formatShortDate(row.rejoinedAt),
        });
        return `${ended} · ${back}`;
    };

    const body = () => {
        if (!isActive) {
            return (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
                    <p className="max-w-xs text-callout text-muted-foreground">{t('cloud.leaves.switchHint')}</p>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={isSwitching || !cloudId}
                        onClick={() => cloudId && void switchCloud(cloudId)}
                    >
                        {isSwitching ? t('cloud.places.switching') : t('cloud.places.switch')}
                    </Button>
                </div>
            );
        }
        if (!isOwner) {
            return (
                <p className="m-auto px-6 py-8 text-center text-caption text-muted-foreground">
                    {t('cloud.leaves.ownerOnly')}
                </p>
            );
        }
        if (leaves.isPending) {
            return (
                <div
                    role="status"
                    aria-label={t('chat.loading')}
                    className="flex flex-1 items-center justify-center py-8"
                >
                    <span className="block h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground motion-reduce:animate-none" />
                </div>
            );
        }
        if (leaves.isError) {
            return (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
                    <p role="alert" className="max-w-xs text-callout text-muted-foreground">
                        {t(membershipCauseKey(leaves.error))}
                    </p>
                    <Button variant="outline" size="sm" onClick={() => void leaves.refetch()}>
                        {t('cloud.leaves.retry')}
                    </Button>
                </div>
            );
        }
        const rows = leaves.data ?? [];
        if (rows.length === 0) {
            return (
                <p className="m-auto px-6 py-8 text-center text-caption text-muted-foreground">
                    {t('cloud.leaves.empty')}
                </p>
            );
        }
        return (
            <SettingsRowGroup>
                {rows.map(row => (
                    <SettingsActionRow
                        key={`${row.userId}:${row.leftAt}`}
                        label={row.user$?.name ?? row.userId}
                        hint={describe(row)}
                        action={
                            canLift(row) ? (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="shrink-0"
                                    disabled={lifting.isPending}
                                    onClick={() => lifting.mutate(row)}
                                >
                                    {t('cloud.leaves.lift')}
                                </Button>
                            ) : undefined
                        }
                    />
                ))}
            </SettingsRowGroup>
        );
    };

    return (
        <PageShell
            title={t('cloud.leaves.title')}
            backTo={`/account/clouds/${cloudId}`}
            backLabel={parentName}
            contentClassName="flex flex-col"
        >
            <p className="mb-4 text-caption text-muted-foreground">{t('cloud.leaves.hint')}</p>
            {body()}
        </PageShell>
    );
};

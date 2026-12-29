import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Inbox } from 'lucide-react';

import { Button } from '@chatic/design-system-components-mobile';
import { CollapsibleSection } from '@chatic/design-system-patterns-mobile';
import type { DomainCloud } from '@chatic/runtime-react';

import { useJoinedCloudList, useSignedInAccountId } from '../../../../hooks/useCloudAccess';
import { useJoinedCloudRows } from '../../../invite/hooks/useJoinedCloudRows';
import { CloudKindInfo, CloudKindTag } from './CloudKindTag';
import { cloudKindCanMove, CLOUD_KINDS, type CloudKind } from './cloudKinds';
import { InviteCloudItem } from './InviteCloudItem';
import { MoveCloudButton } from './MoveCloudButton';
import { useMoveFailureStore } from './useMoveFailureStore';
import { PairedCloudItem } from './PairedCloudItem';
import { isMoveRefused, useRefusedMoveStore } from './useRefusedMoveStore';

export interface JoinedSectionRow {
    cloud: DomainCloud;
    kind: Exclude<CloudKind, 'owned' | 'qrOpened'>;
}

export interface PairedSectionRow {
    cloudId: string;
    name?: string;
}

interface RowSelection {
    selectedId: string | null | undefined;
    isSwitching: boolean;
    hasUnread: (cloudId: string) => boolean;
    onSelectCloud: (cloudId: string) => void;
}

interface SectionFrameProps {
    title: string;
    count?: number;
    actions?: ReactNode;
    footer?: ReactNode;
    isEmpty: boolean;
    placeholder?: ReactNode;
    emptyTitle: string;
    emptyDescription: string;
    children: ReactNode;
}

const SectionFrame = ({
    title,
    count,
    actions,
    footer,
    isEmpty,
    placeholder,
    emptyTitle,
    emptyDescription,
    children,
}: SectionFrameProps) => {
    const { t } = useTranslation();

    return (
        <CollapsibleSection
            title={title}
            toggleLabel={t('cloudSessionSheet.toggleSection')}
            count={count}
            actions={actions}
            footer={footer}
        >
            {placeholder ??
                (isEmpty ? (
                    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
                        <span className="flex size-14 items-center justify-center rounded-full bg-muted">
                            <Inbox size={28} className="text-muted-foreground" />
                        </span>
                        <div className="flex flex-col gap-1">
                            <span className="text-callout font-medium leading-[1.4] text-foreground">{emptyTitle}</span>
                            <span className="text-caption leading-[1.4] text-muted-foreground">{emptyDescription}</span>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col px-2">{children}</div>
                ))}
        </CollapsibleSection>
    );
};

interface InvitedCloudSectionProps extends RowSelection {
    clouds: readonly DomainCloud[];
}

export const InvitedCloudSection = ({
    clouds,
    selectedId,
    isSwitching,
    hasUnread,
    onSelectCloud,
}: InvitedCloudSectionProps) => {
    const { t } = useTranslation();

    return (
        <SectionFrame
            title={t('cloudSessionSheet.sectionInvited')}
            count={clouds.length}
            isEmpty={clouds.length === 0}
            emptyTitle={t('cloudSessionSheet.emptyInvited')}
            emptyDescription={t('cloudSessionSheet.emptyInvitedDescription')}
        >
            {clouds.map(cloud => (
                <InviteCloudItem
                    key={cloud.id}
                    inviteCloud={cloud}
                    isSelected={selectedId === cloud.id}
                    isDisabled={isSwitching}
                    hasUnread={hasUnread(cloud.id ?? '')}
                    onSelectCloud={onSelectCloud}
                />
            ))}
        </SectionFrame>
    );
};

interface JoinedCloudSectionProps extends RowSelection {
    rows: readonly JoinedSectionRow[];
    pairedRows: readonly PairedSectionRow[];
    hiddenMovedCount: number;
    footer?: ReactNode;
    placeholder?: ReactNode;
}

export const JoinedCloudSection = ({
    rows,
    pairedRows,
    hiddenMovedCount,
    footer,
    placeholder,
    selectedId,
    isSwitching,
    hasUnread,
    onSelectCloud,
}: JoinedCloudSectionProps) => {
    const { t } = useTranslation();
    const failures = useMoveFailureStore(state => state.failures);

    return (
        <SectionFrame
            title={t(CLOUD_KINDS.joined.labelKey)}
            actions={<CloudKindInfo kind="joined" />}
            isEmpty={rows.length + pairedRows.length === 0}
            placeholder={placeholder}
            emptyTitle={t('guestCloud.list.emptyJoined')}
            emptyDescription={t('guestCloud.list.emptyJoinedDescription')}
            footer={
                hiddenMovedCount > 0 || footer ? (
                    <>
                        {hiddenMovedCount > 0 && (
                            <p
                                data-testid="cloud-list-hidden-moved"
                                className="break-keep px-4 py-2 text-caption leading-[1.4] text-muted-foreground"
                            >
                                {t('guestCloud.list.hiddenSaved', { count: hiddenMovedCount })}
                            </p>
                        )}
                        {footer}
                    </>
                ) : undefined
            }
        >
            {rows.map(({ cloud, kind }) => {
                const failure = cloud.id ? failures[cloud.id] : undefined;
                return (
                    <div key={cloud.id} data-testid={`joined-cloud-${cloud.id}`}>
                        <div className="flex items-center gap-1.5 pr-2">
                            <div className="min-w-0 flex-1">
                                <InviteCloudItem
                                    inviteCloud={cloud}
                                    isSelected={selectedId === cloud.id}
                                    isDisabled={isSwitching}
                                    hasUnread={hasUnread(cloud.id ?? '')}
                                    onSelectCloud={onSelectCloud}
                                />
                            </div>
                            {kind !== 'joined' && <CloudKindTag kind={kind} />}
                            {cloudKindCanMove(kind) && cloud.id && (
                                <MoveCloudButton cloudId={cloud.id} cloudName={cloud.name} />
                            )}
                        </div>
                        {failure && failure !== 'anotherAccount' && (
                            <p
                                role="alert"
                                data-testid={`cloud-move-failure-${cloud.id}`}
                                className="mx-4 mb-2 break-keep rounded-md bg-[hsl(var(--destructive)/0.08)] px-2.5 py-1.5 text-caption leading-[1.4] text-destructive"
                            >
                                {t(`guestCloud.list.failure.${failure}`)}
                            </p>
                        )}
                    </div>
                );
            })}
            {pairedRows.map(({ cloudId, name }) => (
                <div key={cloudId} className="flex items-center gap-1.5 pr-2">
                    <div className="min-w-0 flex-1">
                        <PairedCloudItem
                            cloudId={cloudId}
                            name={name}
                            isSelected={selectedId === cloudId}
                            isDisabled={isSwitching}
                            onSelectCloud={onSelectCloud}
                            hideLabel
                        />
                    </div>
                    <CloudKindTag kind="qrOpened" />
                </div>
            ))}
        </SectionFrame>
    );
};

export const joinedRowKind = (deviceOnly: boolean, signedIn: boolean, refused: boolean): JoinedSectionRow['kind'] => {
    if (!deviceOnly) return 'joined';
    return signedIn && refused ? 'cannotMove' : 'withoutLogin';
};

interface MergedJoinedCloudSectionProps extends RowSelection {
    deviceClouds: readonly DomainCloud[];
    catalogClouds: readonly DomainCloud[];
    pairedRows: readonly PairedSectionRow[];
    footer?: ReactNode;
}

export const MergedJoinedCloudSection = ({
    deviceClouds,
    catalogClouds,
    pairedRows,
    ...rest
}: MergedJoinedCloudSectionProps) => {
    const { t } = useTranslation();
    const accountId = useSignedInAccountId();
    const refused = useRefusedMoveStore(state => state.refused);
    const joinedList = useJoinedCloudList();
    const catalogIds = useMemo(
        () => new Set(catalogClouds.map(c => c.id).filter((id): id is string => !!id)),
        [catalogClouds]
    );
    const merged = useJoinedCloudRows(deviceClouds, catalogIds);
    const rows = useMemo(
        () =>
            (merged?.rows ?? []).map(({ cloud, deviceOnly }) => ({
                cloud,
                kind: joinedRowKind(deviceOnly, !!accountId, isMoveRefused(refused, accountId, cloud.id)),
            })),
        [merged, accountId, refused]
    );
    const pairedIds = useMemo(() => new Set(pairedRows.map(row => row.cloudId)), [pairedRows]);
    const placeholder = !accountId ? undefined : joinedList.isError ? (
        <div className="flex items-center justify-center gap-2 px-3 py-4 text-footnote leading-5 text-muted-foreground">
            <span>{t('cloudSessionSheet.errorLoading')}</span>
            <Button variant="ghost" size="sm" onClick={() => void joinedList.refetch()}>
                {t('cloudSessionSheet.retry')}
            </Button>
        </div>
    ) : !joinedList.isFetched ? (
        <div data-testid="joined-clouds-loading" className="flex flex-col gap-[15px] px-3 py-2">
            {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex items-center gap-2">
                    <div className="h-[46px] w-[46px] animate-pulse rounded-full bg-muted" />
                    <div className="h-4 w-24 animate-pulse rounded bg-muted" />
                </div>
            ))}
        </div>
    ) : undefined;

    return (
        <JoinedCloudSection
            {...rest}
            rows={rows.filter(row => !pairedIds.has(row.cloud.id ?? ''))}
            pairedRows={pairedRows}
            hiddenMovedCount={merged?.hiddenSavedCount ?? 0}
            placeholder={placeholder}
        />
    );
};

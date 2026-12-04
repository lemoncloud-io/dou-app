import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Inbox } from 'lucide-react';

import { CollapsibleSection } from '@chatic/design-system-patterns-mobile';
import type { DomainCloud } from '@chatic/runtime-react';

import { GuestCloudRowActions } from '../../../invite/components/GuestCloudRowActions';
import { useJoinedCloudRows, type JoinedCloudListRow } from '../../../invite/hooks/useJoinedCloudRows';
import { InviteCloudItem } from './InviteCloudItem';

interface InvitedCloudSectionProps {
    rows: readonly JoinedCloudListRow[];
    selectedId: string | null | undefined;
    isSwitching: boolean;
    hasUnread: (cloudId: string) => boolean;
    onSelectCloud: (cloudId: string) => void;
    infoHint?: ReactNode;
    footer?: ReactNode;
}

export const InvitedCloudSection = ({
    rows,
    selectedId,
    isSwitching,
    hasUnread,
    onSelectCloud,
    infoHint,
    footer,
}: InvitedCloudSectionProps) => {
    const { t } = useTranslation();

    return (
        <CollapsibleSection
            title={t('cloudSessionSheet.sectionInvited')}
            toggleLabel={t('cloudSessionSheet.toggleSection')}
            count={rows.length}
            actions={infoHint}
            footer={footer}
        >
            {rows.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
                    <span className="flex size-14 items-center justify-center rounded-full bg-secondary">
                        <Inbox size={28} className="text-muted-foreground" />
                    </span>
                    <div className="flex flex-col gap-1">
                        <span className="text-[15px] font-medium leading-[1.4] text-foreground">
                            {t('cloudSessionSheet.emptyInvited')}
                        </span>
                        <span className="text-[13px] leading-[1.4] text-muted-foreground">
                            {t('cloudSessionSheet.emptyInvitedDescription')}
                        </span>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col px-2">
                    {rows.map(({ cloud, deviceOnly }) => (
                        <div key={cloud.id} className="flex items-center">
                            <InviteCloudItem
                                inviteCloud={cloud}
                                isSelected={selectedId === cloud.id}
                                isDisabled={isSwitching}
                                hasUnread={hasUnread(cloud.id ?? '')}
                                onSelectCloud={onSelectCloud}
                                tag={deviceOnly ? t('guestCloud.kind.deviceOnly') : undefined}
                            />
                            {deviceOnly && cloud.id && (
                                <GuestCloudRowActions cloudId={cloud.id} cloudName={cloud.name} />
                            )}
                        </div>
                    ))}
                </div>
            )}
        </CollapsibleSection>
    );
};

interface MergedInvitedCloudSectionProps extends Omit<InvitedCloudSectionProps, 'rows' | 'footer'> {
    deviceClouds: readonly DomainCloud[];
    catalogClouds: readonly DomainCloud[];
}

export const MergedInvitedCloudSection = ({ deviceClouds, catalogClouds, ...rest }: MergedInvitedCloudSectionProps) => {
    const { t } = useTranslation();
    const catalogIds = useMemo(
        () => new Set(catalogClouds.map(c => c.id).filter((id): id is string => !!id)),
        [catalogClouds]
    );
    const merged = useJoinedCloudRows(deviceClouds, catalogIds);
    const hidden = merged?.hiddenSavedCount ?? 0;

    return (
        <InvitedCloudSection
            {...rest}
            rows={merged?.rows ?? []}
            footer={
                hidden > 0 ? (
                    <p className="px-4 py-2 text-[13px] leading-[1.4] text-description">
                        {t('guestCloud.list.hiddenSaved', { count: hidden })}
                    </p>
                ) : undefined
            }
        />
    );
};

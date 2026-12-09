import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { Badge, Button } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudSave } from '../hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestCloudLoginSheet } from './GuestCloudLoginSheet';
import { GuestCloudRowActions } from './GuestCloudRowActions';
import { InfoHint } from './InfoHint';

const useDeviceOnlyClouds = () => {
    const { invitedClouds } = useInvitedClouds();
    return invitedClouds.filter((cloud): cloud is typeof cloud & { id: string } => !!cloud.id && !cloud.linkedAccount);
};

const SignedOutGuestClouds = () => {
    const { t } = useTranslation();
    const clouds = useDeviceOnlyClouds();
    if (clouds.length === 0) return null;

    return (
        <MenuCard>
            <div data-testid="guest-cloud-signed-out-list">
                <p className="px-4 pb-1 pt-3 text-[14px] font-medium text-description">
                    {t('guestCloud.myPageSignedOut', { count: clouds.length })}
                </p>
                {clouds.map(cloud => (
                    <div key={cloud.id} className="flex min-h-[52px] items-center gap-2 pl-4">
                        <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">
                            {cloud.name || cloud.id}
                        </span>
                        <GuestCloudRowActions cloudId={cloud.id} cloudName={cloud.name} />
                    </div>
                ))}
            </div>
        </MenuCard>
    );
};

const SignedInSaveRow = () => {
    const { t } = useTranslation();
    const { enabled, candidates } = useGuestCloudSave();
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);
    if (!enabled || candidates.length === 0) return null;

    return (
        <MenuCard>
            <ListRow
                title={t('guestCloud.myPageRow', { count: candidates.length })}
                trailing={<IconChevronRight className="size-[18px] text-description" />}
                onClick={() => setSheetOpen(true)}
            />
        </MenuCard>
    );
};

const GuestCloudSaveRowBody = () => {
    const accountId = useSignedInAccountId();
    const paired = runtime.session.useIsPairedSession();
    if (paired) return null;
    return accountId ? <SignedInSaveRow /> : <SignedOutGuestClouds />;
};

export const GuestCloudSaveRow = () => (useGuestCloudSaveEnabled() ? <GuestCloudSaveRowBody /> : null);

const DeviceOnlyCloudsCardBody = () => {
    const { t } = useTranslation();
    const clouds = useDeviceOnlyClouds();
    const [moving, setMoving] = useState<{ id: string; name?: string } | null>(null);
    if (clouds.length === 0) return null;

    return (
        <>
            <MenuCard>
                <section data-testid="device-only-clouds" className="flex flex-col">
                    <div className="flex items-center gap-1 px-4 pb-1 pt-2">
                        <h2 className="text-[15px] font-semibold text-foreground">
                            {t('mypage.accountScreens.deviceOnly.title', { count: clouds.length })}
                        </h2>
                        <InfoHint
                            label={t('mypage.accountScreens.deviceOnly.infoLabel')}
                            text={t('mypage.accountScreens.deviceOnly.info')}
                            className="size-7"
                        />
                    </div>
                    {clouds.map(cloud => (
                        <div key={cloud.id} className="flex min-h-[52px] items-center gap-2 px-4">
                            <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">
                                {cloud.name || cloud.id}
                            </span>
                            <Badge tone="muted" className="shrink-0 px-2 py-0.5 text-[12px] font-medium">
                                {t('guestCloud.kind.deviceOnly')}
                            </Badge>
                            <Button
                                variant="outline"
                                tone="black"
                                size="sm"
                                className="shrink-0"
                                data-testid={`device-only-move-${cloud.id}`}
                                onClick={() => setMoving({ id: cloud.id, name: cloud.name })}
                            >
                                {t('mypage.accountScreens.deviceOnly.move')}
                            </Button>
                        </div>
                    ))}
                </section>
            </MenuCard>
            <p className="break-keep px-1 text-[13px] leading-[1.5] text-description">
                {t('mypage.accountScreens.deviceOnly.leaveHint')}
            </p>
            {moving && (
                <GuestCloudLoginSheet cloudId={moving.id} cloudName={moving.name} onClose={() => setMoving(null)} />
            )}
        </>
    );
};

export const DeviceOnlyCloudsCard = () => (useGuestCloudSaveEnabled() ? <DeviceOnlyCloudsCardBody /> : null);

const DeviceOnlyMoveRowBody = () => {
    const { t } = useTranslation();
    const { enabled, candidates } = useGuestCloudSave();
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);
    if (!enabled || candidates.length === 0) return null;

    return (
        <ListRow
            data-testid="device-only-move-row"
            title={t('mypage.accountScreens.deviceOnly.title', { count: candidates.length })}
            subtitle={
                <span className="font-semibold text-foreground">{t('mypage.accountScreens.row.moveToAccount')}</span>
            }
            trailing={<IconChevronRight className="size-[18px] text-description" />}
            onClick={() => setSheetOpen(true)}
        />
    );
};

export const DeviceOnlyMoveRow = () => (useGuestCloudSaveEnabled() ? <DeviceOnlyMoveRowBody /> : null);

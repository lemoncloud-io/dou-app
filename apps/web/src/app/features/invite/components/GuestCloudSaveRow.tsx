import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudSave } from '../hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestCloudRowActions } from './GuestCloudRowActions';

const SignedOutGuestClouds = () => {
    const { t } = useTranslation();
    const { invitedClouds } = useInvitedClouds();
    const clouds = invitedClouds.filter(cloud => !!cloud.id && !cloud.linkedAccount);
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
                        <GuestCloudRowActions cloudId={cloud.id as string} cloudName={cloud.name} />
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

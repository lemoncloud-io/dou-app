import { useTranslation } from 'react-i18next';

import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useNavigateToLogin } from '../../auth/hooks';
import { useGuestCloudSave } from '../hooks/useGuestCloudSave';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

const GuestCloudSaveRowBody = () => {
    const { t } = useTranslation();
    const accountId = useSignedInAccountId();
    const goToLogin = useNavigateToLogin();
    const { enabled, candidates } = useGuestCloudSave();
    const { invitedClouds } = useInvitedClouds();
    const setSheetOpen = useGuestCloudStore(state => state.setSheetOpen);

    const count = accountId ? candidates.length : invitedClouds.filter(cloud => !cloud.linkedAccount).length;
    if (!enabled || count === 0) return null;

    return (
        <MenuCard>
            <ListRow
                title={t('guestCloud.myPageRow', { count })}
                trailing={<IconChevronRight className="size-[18px] text-description" />}
                onClick={() => (accountId ? setSheetOpen(true) : goToLogin())}
            />
        </MenuCard>
    );
};

export const GuestCloudSaveRow = () => (useGuestCloudSaveEnabled() ? <GuestCloudSaveRowBody /> : null);

import { useTranslation } from 'react-i18next';

import { BottomSheet } from '@chatic/design-system-patterns-mobile';

import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestSignInButtons } from './GuestSignInButtons';

interface GuestCloudLoginSheetProps {
    cloudId: string;
    cloudName?: string;
    onClose: () => void;
}

export const GuestCloudLoginSheet = ({ cloudId, cloudName, onClose }: GuestCloudLoginSheetProps) => {
    const { t } = useTranslation();
    const setPendingSave = useGuestCloudStore(state => state.setPendingSave);

    return (
        <BottomSheet
            open
            onOpenChange={value => !value && onClose()}
            title={t('guestCloud.loginSheet.title', { name: cloudName ?? '' })}
            description={t('guestCloud.loginSheet.description')}
            onClose={onClose}
            closeLabel={t('common.close')}
        >
            <div className="flex flex-col gap-4 px-4 pb-6 pt-2">
                <p className="break-keep text-footnote leading-[1.45] text-muted-foreground">
                    {t('guestCloud.loginSheet.description')}
                </p>
                <GuestSignInButtons onStart={() => setPendingSave({ cloudId })} onSignedIn={onClose} />
            </div>
        </BottomSheet>
    );
};

import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { AlertDialog, BottomSheet } from '@chatic/design-system-patterns-mobile';

import { usePushNavigate } from '../../../bridge/navigation/usePushNavigate';
import { useGuestCloudSaveEnabled } from '../../../hooks/useCloudAccess';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestSignInButtons } from './GuestSignInButtons';

const HiddenCloudPromptBody = () => {
    const { t } = useTranslation();
    const prompt = useGuestCloudStore(state => state.hiddenPrompt);
    const setPrompt = useGuestCloudStore(state => state.setHiddenPrompt);
    const navigateToPush = usePushNavigate();
    const pathRef = useRef<string | null>(null);

    if (!prompt) return null;
    const close = () => setPrompt(null);

    if (prompt.access === 'otherAccount') {
        return (
            <AlertDialog
                open
                onOpenChange={next => !next && close()}
                title={t('guestCloud.hidden.otherAccount.title')}
                description={t('guestCloud.hidden.otherAccount.description')}
                confirmLabel={t('inviteAccept.confirm')}
                onConfirm={close}
            />
        );
    }

    return (
        <BottomSheet
            open
            onOpenChange={next => !next && close()}
            title={t('guestCloud.hidden.signIn.title')}
            description={t('guestCloud.hidden.signIn.description')}
            onClose={close}
            closeLabel={t('common.close')}
        >
            <div className="flex flex-col gap-4 px-4 pb-6 pt-2" data-testid="hidden-cloud-sign-in">
                <p className="break-keep text-footnote leading-[1.45] text-muted-foreground">
                    {t('guestCloud.hidden.signIn.description')}
                </p>
                <GuestSignInButtons
                    onStart={() => {
                        pathRef.current = prompt.path;
                    }}
                    onSignedIn={() => {
                        const path = pathRef.current ?? prompt.path;
                        close();
                        void navigateToPush(path);
                    }}
                />
            </div>
        </BottomSheet>
    );
};

export const HiddenCloudPromptHost = () => (useGuestCloudSaveEnabled() ? <HiddenCloudPromptBody /> : null);

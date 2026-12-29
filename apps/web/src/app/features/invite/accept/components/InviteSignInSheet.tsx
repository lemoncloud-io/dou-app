import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Smartphone } from 'lucide-react';

import { Button } from '@chatic/design-system-components-mobile';
import { BottomSheet } from '@chatic/design-system-patterns-mobile';

import { PhoneVerifySheet } from '../../../auth/components/PhoneVerifySheet';
import { useProviderSignIn } from '../../../auth/hooks/useProviderSignIn';
import { AppleIcon, GoogleIcon } from '../../../mypage/components/SocialProviderIcons';

interface InviteSignInSheetProps {
    open: boolean;
    onClose: () => void;
    onSignedIn: () => void;
}

export const InviteSignInSheet = ({ open, onClose, onSignedIn }: InviteSignInSheetProps) => {
    const { t } = useTranslation();
    const [phoneOpen, setPhoneOpen] = useState(false);
    const signedIn = () => {
        setPhoneOpen(false);
        onClose();
        onSignedIn();
    };
    const provider = useProviderSignIn(signedIn);
    const busy = provider.pending !== null;

    return (
        <>
            <BottomSheet
                open={open && !phoneOpen}
                onOpenChange={value => !value && !busy && onClose()}
                title={t('inviteAccept.signInSheet.title')}
                onClose={busy ? undefined : onClose}
                closeLabel={t('common.close')}
            >
                <div className="flex flex-col gap-2 px-4 pb-6 pt-2" data-testid="invite-sign-in-sheet">
                    {provider.offersGoogle && (
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            className="bg-background"
                            icon={<GoogleIcon />}
                            loading={provider.pending === 'google'}
                            disabled={busy}
                            onClick={() => provider.start('google')}
                        >
                            {t('inviteAccept.signInSheet.google')}
                        </Button>
                    )}
                    {provider.offersApple && (
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            className="bg-background"
                            icon={<AppleIcon />}
                            loading={provider.pending === 'apple'}
                            disabled={busy}
                            onClick={() => provider.start('apple')}
                        >
                            {t('inviteAccept.signInSheet.apple')}
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        size="lg"
                        fullWidth
                        className="bg-background"
                        icon={<Smartphone size={18} aria-hidden />}
                        disabled={busy}
                        data-testid="invite-sign-in-phone"
                        onClick={() => setPhoneOpen(true)}
                    >
                        {t('inviteAccept.signInSheet.phone')}
                    </Button>
                    <p className="mt-2 break-keep text-center text-caption leading-[1.45] text-muted-foreground">
                        {t('inviteAccept.signInSheet.phoneNote')}
                    </p>
                </div>
            </BottomSheet>
            {open && phoneOpen && (
                <PhoneVerifySheet mode="login" onVerified={signedIn} onClose={() => setPhoneOpen(false)} />
            )}
        </>
    );
};

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Smartphone } from 'lucide-react';

import type { PhoneCountry } from '@chatic/format/phone';
import { Button } from '@chatic/design-system-components-mobile';

import { PhoneVerifySheet } from '../../auth/components/PhoneVerifySheet';
import { useProviderSignIn } from '../../auth/hooks/useProviderSignIn';
import { AppleIcon, GoogleIcon } from '../../mypage/components/SocialProviderIcons';
import { InfoHint } from './InfoHint';

interface GuestSignInButtonsProps {
    phone?: { national: string; country: PhoneCountry };
    phoneNote?: string;
    onStart: () => void;
    onSignedIn: () => void;
}

export const GuestSignInButtons = ({ phone, phoneNote, onStart, onSignedIn }: GuestSignInButtonsProps) => {
    const { t } = useTranslation();
    const [phoneOpen, setPhoneOpen] = useState(false);
    const provider = useProviderSignIn(onSignedIn);
    const busy = provider.pending !== null;

    const phoneButton = (
        <Button
            variant="outline"
            fullWidth
            disabled={busy}
            data-testid="guest-sign-in-phone"
            icon={<Smartphone size={18} aria-hidden />}
            onClick={() => {
                onStart();
                setPhoneOpen(true);
            }}
        >
            {t('guestCloud.signIn.phone')}
        </Button>
    );

    return (
        <div className="flex flex-col gap-2">
            {provider.offersGoogle && (
                <Button
                    variant="outline"
                    fullWidth
                    disabled={busy}
                    loading={provider.pending === 'google'}
                    icon={<GoogleIcon />}
                    onClick={() => {
                        onStart();
                        provider.start('google');
                    }}
                >
                    {t('guestCloud.signIn.google')}
                </Button>
            )}
            {provider.offersApple && (
                <Button
                    variant="outline"
                    fullWidth
                    disabled={busy}
                    loading={provider.pending === 'apple'}
                    icon={<AppleIcon />}
                    onClick={() => {
                        onStart();
                        provider.start('apple');
                    }}
                >
                    {t('guestCloud.signIn.apple')}
                </Button>
            )}
            {phoneNote ? (
                <>
                    {phoneButton}
                    <p className="break-keep pt-1 text-center text-[13px] leading-[1.45] text-description">
                        {phoneNote}
                    </p>
                </>
            ) : (
                <div className="flex items-center gap-1">
                    {phoneButton}
                    <InfoHint label={t('guestCloud.signIn.phoneInfoLabel')} text={t('guestCloud.signIn.phoneInfo')} />
                </div>
            )}
            {phoneOpen && (
                <PhoneVerifySheet
                    mode="login"
                    initialPhone={phone}
                    onVerified={() => {
                        setPhoneOpen(false);
                        onSignedIn();
                    }}
                    onClose={() => setPhoneOpen(false)}
                />
            )}
        </div>
    );
};

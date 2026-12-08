import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Loader2, Smartphone } from 'lucide-react';

import type { PhoneCountry } from '@chatic/format/phone';

import { PhoneVerifySheet } from '../../auth/components/PhoneVerifySheet';
import { useProviderSignIn } from '../../auth/hooks/useProviderSignIn';
import { AppleIcon, GoogleIcon } from '../../mypage/components/SocialProviderIcons';
import { InfoHint } from './InfoHint';

const BUTTON =
    'flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-input-border text-[14px] font-medium text-foreground disabled:opacity-50';

interface GuestSignInButtonsProps {
    phone?: { national: string; country: PhoneCountry };
    onStart: () => void;
    onSignedIn: () => void;
}

export const GuestSignInButtons = ({ phone, onStart, onSignedIn }: GuestSignInButtonsProps) => {
    const { t } = useTranslation();
    const [phoneOpen, setPhoneOpen] = useState(false);
    const provider = useProviderSignIn(onSignedIn);
    const busy = provider.pending !== null;

    return (
        <div className="flex flex-col gap-2">
            {provider.offersGoogle && (
                <button
                    type="button"
                    className={BUTTON}
                    disabled={busy}
                    onClick={() => {
                        onStart();
                        provider.start('google');
                    }}
                >
                    {provider.pending === 'google' ? <Loader2 size={18} className="animate-spin" /> : <GoogleIcon />}
                    {t('guestCloud.signIn.google')}
                </button>
            )}
            {provider.offersApple && (
                <button
                    type="button"
                    className={BUTTON}
                    disabled={busy}
                    onClick={() => {
                        onStart();
                        provider.start('apple');
                    }}
                >
                    {provider.pending === 'apple' ? <Loader2 size={18} className="animate-spin" /> : <AppleIcon />}
                    {t('guestCloud.signIn.apple')}
                </button>
            )}
            <div className="flex items-center gap-1">
                <button
                    type="button"
                    className={BUTTON}
                    disabled={busy}
                    data-testid="guest-sign-in-phone"
                    onClick={() => {
                        onStart();
                        setPhoneOpen(true);
                    }}
                >
                    <Smartphone size={18} aria-hidden />
                    {t('guestCloud.signIn.phone')}
                </button>
                <InfoHint label={t('guestCloud.signIn.phoneInfoLabel')} text={t('guestCloud.signIn.phoneInfo')} />
            </div>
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

import { Mail, QrCode, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { Button, TextLink } from '@chatic/design-system-components-mobile';
import { runtime } from '@chatic/runtime-react';

import { useDevicePairingEnabled } from '../../../../hooks/useDevicePairingEnabled';
import { useNavigateWithTransition } from '../../../../navigation/usePageTransition';
import { ROUTES } from '../../../../routes/paths';
import { PageHeader } from '../../../../ui/components';
import { AppleIcon, GoogleIcon } from '../../../mypage/components/SocialProviderIcons';
import { useLeaveLogin } from '../../hooks/useLeaveLogin';
import { useProviderSignIn } from '../../hooks/useProviderSignIn';
import { usePhoneSignInMemory } from '../../stores/usePhoneSignInMemory';
import { newAccountCheckFor } from '../../utils/newAccountCheck';
import { PhoneVerifySheet } from '../PhoneVerifySheet';
import { NewAccountCheckSheet } from './NewAccountCheckSheet';

type OpenSheet = 'check' | 'phone' | null;

const POLICY_LINK = 'font-medium text-foreground underline underline-offset-2 disabled:opacity-50';

export const OneScreenLogin = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const navigate = useNavigateWithTransition();
    const leave = useLeaveLogin();
    const provider = useProviderSignIn(leave);
    const pairingEnabled = useDevicePairingEnabled();
    const emailLoginEnabled = runtime.settings.useConfigValue<boolean>('feature.auth.emailLogin') === true;
    const signedInWithPhoneBefore = usePhoneSignInMemory(state => state.signedInWithPhone);
    const rememberPhoneSignIn = usePhoneSignInMemory(state => state.rememberPhoneSignIn);
    const [sheet, setSheet] = useState<OpenSheet>(null);

    const busy = provider.pending !== null;
    const check = newAccountCheckFor({
        offersSocial: provider.offersGoogle,
        offersQr: pairingEnabled,
        signedInWithPhoneBefore,
    });
    const openQr = () => navigate(ROUTES.mypage.pairing.code, { state: location.state });

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader title="" />

            <div className="flex flex-1 flex-col overflow-y-auto overscroll-none px-6 pb-safe-bottom">
                <div className="flex flex-col gap-2.5 pt-6">
                    <h1 className="text-[26px] font-bold leading-[35px] text-foreground">
                        {t('oneScreenLogin.title')}
                    </h1>
                    <p className="break-keep text-callout leading-[23px] text-muted-foreground">
                        {t('oneScreenLogin.subtitle')}
                    </p>
                </div>

                <div className="flex flex-col gap-2.5 pt-8">
                    {provider.offersGoogle && (
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            data-testid="login-google"
                            disabled={busy}
                            loading={provider.pending === 'google'}
                            aria-busy={provider.pending === 'google'}
                            icon={<GoogleIcon />}
                            onClick={() => provider.start('google')}
                        >
                            {t('mypageLogin.continueWithGoogle')}
                        </Button>
                    )}
                    {provider.offersApple && (
                        <Button
                            tone="black"
                            size="lg"
                            fullWidth
                            data-testid="login-apple"
                            disabled={busy}
                            loading={provider.pending === 'apple'}
                            aria-busy={provider.pending === 'apple'}
                            icon={<AppleIcon />}
                            onClick={() => provider.start('apple')}
                        >
                            {t('mypageLogin.continueWithApple')}
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        size="lg"
                        fullWidth
                        data-testid="login-phone"
                        disabled={busy}
                        icon={<Smartphone size={20} aria-hidden />}
                        onClick={() => setSheet(check === 'none' ? 'phone' : 'check')}
                    >
                        {t('oneScreenLogin.phone')}
                    </Button>
                    {emailLoginEnabled && (
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            data-testid="login-email"
                            disabled={busy}
                            icon={<Mail size={20} aria-hidden />}
                            onClick={() => navigate(ROUTES.mypage.loginEmail, { state: location.state })}
                        >
                            {t('mypageLogin.continueWithEmail')}
                        </Button>
                    )}
                </div>

                {pairingEnabled && (
                    <div className="flex flex-col gap-2 pt-7">
                        <div className="flex items-center gap-3 pb-3">
                            <span className="h-px flex-1 bg-border" />
                            <span className="text-caption text-muted-foreground">{t('mypageLogin.or')}</span>
                            <span className="h-px flex-1 bg-border" />
                        </div>
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            data-testid="login-pairing"
                            disabled={busy}
                            icon={<QrCode size={20} aria-hidden />}
                            onClick={openQr}
                        >
                            {t('oneScreenLogin.qr')}
                        </Button>
                        <p className="text-center text-caption leading-[19px] text-muted-foreground">
                            {t('oneScreenLogin.qrHint')}
                        </p>
                    </div>
                )}

                <div className="mt-auto flex flex-col items-center gap-3 pb-6 pt-10">
                    <p className="break-keep text-center text-caption leading-[20px] text-muted-foreground">
                        {t('oneScreenLogin.newOrReturning')}
                    </p>
                    <p className="text-center text-tiny leading-[1.5] text-muted-foreground">
                        <Trans
                            i18nKey="mypageLogin.termsAgreementLinks"
                            components={{
                                terms: (
                                    // eslint-disable-next-line jsx-a11y/control-has-associated-label -- Trans puts the link text from the translation inside this button
                                    <button
                                        type="button"
                                        data-testid="login-terms"
                                        disabled={busy}
                                        onClick={() => navigate(ROUTES.mypage.policy.terms)}
                                        className={POLICY_LINK}
                                    />
                                ),
                                privacy: (
                                    // eslint-disable-next-line jsx-a11y/control-has-associated-label -- Trans puts the link text from the translation inside this button
                                    <button
                                        type="button"
                                        data-testid="login-privacy"
                                        disabled={busy}
                                        onClick={() => navigate(ROUTES.mypage.policy.privacy)}
                                        className={POLICY_LINK}
                                    />
                                ),
                            }}
                        />
                    </p>
                    <TextLink
                        data-testid="login-help"
                        className="text-caption"
                        withChevron
                        onClick={() => navigate(ROUTES.help.root)}
                    >
                        {t('oneScreenLogin.help')}
                    </TextLink>
                </div>
            </div>

            {sheet === 'check' && check !== 'none' && (
                <NewAccountCheckSheet
                    check={check}
                    offersApple={provider.offersApple}
                    pending={provider.pending}
                    onProvider={provider.start}
                    onQr={() => {
                        setSheet(null);
                        openQr();
                    }}
                    onContinueWithPhone={() => setSheet('phone')}
                    onClose={() => setSheet(null)}
                />
            )}
            {sheet === 'phone' && (
                <PhoneVerifySheet
                    mode="login"
                    onVerified={() => {
                        rememberPhoneSignIn();
                        leave();
                    }}
                    onClose={() => setSheet(null)}
                />
            )}
        </div>
    );
};

import { Mail, MonitorSmartphone, Smartphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { cn } from '@chatic/design-system-primitives';
import { BrandMark, Button } from '@chatic/design-system-components-mobile';
import { runtime } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { logger } from '@chatic/logger';
import type { AppMessageData, OAuthCodeResult, OAuthLoginResult } from '@chatic/bridge-messages';

import { PageHeader } from '../../../ui/components';
import { PhoneVerifySheet } from '../../auth/components/PhoneVerifySheet';
import { OneScreenLogin } from '../../auth/components/login/OneScreenLogin';
import { useLeaveLogin } from '../../auth/hooks/useLeaveLogin';
import { useOneScreenLoginEnabled } from '../../../hooks/useOneScreenLoginEnabled';
import { signInFailureDescriptionKey } from '../../auth/hooks/useProviderSignIn';
import { ROUTES } from '../../../routes/paths';
import { useGuestCloudStore } from '../../invite/stores/useGuestCloudStore';
import { AppleIcon, GoogleIcon } from '../components';
import { useDevicePairingEnabled } from '../../../hooks/useDevicePairingEnabled';

const isRelayCode = (result: OAuthLoginResult): result is OAuthCodeResult =>
    typeof (result as Partial<OAuthCodeResult>).code === 'string';

const ClassicLoginPage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const location = useLocation();
    const navigate = useNavigateWithTransition();
    const [isOAuthPending, setIsOAuthPending] = useState(false);
    const [activeProvider, setActiveProvider] = useState<'google' | 'apple' | null>(null);
    const [isPhoneOpen, setIsPhoneOpen] = useState(false);
    const [isCodeExchangePending, setIsCodeExchangePending] = useState(false);
    const pairingEnabled = useDevicePairingEnabled();
    const emailLoginEnabled = runtime.settings.useConfigValue<boolean>('feature.auth.emailLogin') === true;

    const providerSignIn = runtime.signIn.providerSignIn;
    const offersSocial = providerSignIn !== null;
    const offersApple = providerSignIn?.providers.includes('apple') ?? false;
    const { mutateAsync: loginRelaySocial, isPending: isLoginRelaySocialPending } =
        runtime.session.useLoginRelaySocial();

    const leaveForReturnTo = useLeaveLogin();

    const reportOAuthFailure = (error: unknown) => {
        logger.error('AUTH', '[LoginPage] OAuth login failed', { error });
        toast({
            title: t('mypageLogin.error'),
            description: t(signInFailureDescriptionKey(error)),
            variant: 'destructive',
        });
    };

    const handleOAuthResult = (message: AppMessageData<'OnOAuthLogin'>) => {
        setIsOAuthPending(false);
        setActiveProvider(null);

        if (!message.success) {
            reportOAuthFailure(message.error);
            return;
        }

        const result = message.data.result;
        if (!result) {
            logger.warn('AUTH', '[LoginPage] native oauth closed with no credential');
            return;
        }

        void (async () => {
            try {
                if (isRelayCode(result)) {
                    setIsCodeExchangePending(true);
                    try {
                        await runtime.session.createCredentialsByProvider(result.provider, result.code, {
                            linkCurrentSession: true,
                        });
                    } finally {
                        setIsCodeExchangePending(false);
                    }
                } else {
                    await loginRelaySocial({ body: result, provider: result.provider });
                }
                logger.info('AUTH', '[LoginPage] social login succeeded', {
                    provider: result.provider,
                    via: isRelayCode(result) ? 'relay-code' : 'native-token',
                });

                leaveForReturnTo();
            } catch (e) {
                reportOAuthFailure(e);
            }
        })();
    };

    const handleOAuthResultRef = useRef(handleOAuthResult);
    useEffect(() => {
        handleOAuthResultRef.current = handleOAuthResult;
    });
    useEffect(() => providerSignIn?.onResult(message => handleOAuthResultRef.current(message)), [providerSignIn]);

    const handleOAuthLogin = (provider: 'google' | 'apple') => {
        if (!providerSignIn) return;
        setIsOAuthPending(true);
        setActiveProvider(provider);
        providerSignIn.start(provider);
    };

    const isLoading = isOAuthPending || isLoginRelaySocialPending || isCodeExchangePending;

    const openPolicy = (path: string) => navigate(path);

    const policyLinkClass = 'font-medium text-foreground underline underline-offset-2 disabled:opacity-50';

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader title="" />

            <div className="flex flex-1 flex-col justify-center overflow-y-auto overscroll-none px-6 pb-safe-bottom">
                <div className="flex flex-col items-center pb-10">
                    <BrandMark height={40} />
                </div>

                {offersSocial && (
                    <div className="flex flex-col gap-3">
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            onClick={() => handleOAuthLogin('google')}
                            data-testid="login-google"
                            disabled={isLoading}
                            aria-busy={isLoading && activeProvider === 'google'}
                            loading={isLoading && activeProvider === 'google'}
                            icon={<GoogleIcon />}
                        >
                            {t('mypageLogin.continueWithGoogle')}
                        </Button>

                        {offersApple && (
                            <Button
                                tone="black"
                                size="lg"
                                fullWidth
                                onClick={() => handleOAuthLogin('apple')}
                                disabled={isLoading}
                                aria-busy={isLoading && activeProvider === 'apple'}
                                loading={isLoading && activeProvider === 'apple'}
                                icon={<AppleIcon />}
                            >
                                {t('mypageLogin.continueWithApple')}
                            </Button>
                        )}
                    </div>
                )}

                <div className={cn('flex flex-col gap-3', offersSocial && 'mt-8')}>
                    {offersSocial && (
                        <div className="flex items-center gap-3">
                            <span className="h-px flex-1 bg-border" />
                            <span className="text-caption text-muted-foreground">{t('mypageLogin.or')}</span>
                            <span className="h-px flex-1 bg-border" />
                        </div>
                    )}

                    <p className="text-center text-caption leading-[1.5] text-muted-foreground">
                        {offersSocial ? t('mypageLogin.socialFirstNotice') : t('mypageLogin.socialFirstNoticeBrowser')}
                    </p>

                    <Button
                        variant="outline"
                        size="lg"
                        fullWidth
                        onClick={() => setIsPhoneOpen(true)}
                        disabled={isLoading}
                        data-testid="login-phone"
                        icon={<Smartphone size={20} aria-hidden />}
                    >
                        {t('mypageLogin.continueWithPhone')}
                    </Button>

                    {emailLoginEnabled && (
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            onClick={() => navigate(ROUTES.mypage.loginEmail, { state: location.state })}
                            disabled={isLoading}
                            data-testid="login-email"
                            icon={<Mail size={20} aria-hidden />}
                        >
                            {t('mypageLogin.continueWithEmail')}
                        </Button>
                    )}

                    {pairingEnabled && (
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            onClick={() => navigate(ROUTES.mypage.pairing.code, { state: location.state })}
                            disabled={isLoading}
                            data-testid="login-pairing"
                            icon={<MonitorSmartphone size={20} aria-hidden />}
                        >
                            {t('pairing.entry.login')}
                        </Button>
                    )}
                </div>

                <p className="mt-6 text-center text-tiny leading-[1.5] text-muted-foreground">
                    <Trans
                        i18nKey="mypageLogin.termsAgreementLinks"
                        defaults="By continuing, you agree to our <terms>Terms</terms> & <privacy>Privacy Policy</privacy>"
                        components={{
                            terms: (
                                // eslint-disable-next-line jsx-a11y/control-has-associated-label -- Trans puts the link text from the translation inside this button
                                <button
                                    type="button"
                                    data-testid="login-terms"
                                    disabled={isLoading}
                                    onClick={() => openPolicy(ROUTES.mypage.policy.terms)}
                                    className={policyLinkClass}
                                />
                            ),
                            privacy: (
                                // eslint-disable-next-line jsx-a11y/control-has-associated-label -- Trans puts the link text from the translation inside this button
                                <button
                                    type="button"
                                    data-testid="login-privacy"
                                    disabled={isLoading}
                                    onClick={() => openPolicy(ROUTES.mypage.policy.privacy)}
                                    className={policyLinkClass}
                                />
                            ),
                        }}
                    />
                </p>
            </div>

            {isPhoneOpen && (
                <PhoneVerifySheet mode="login" onVerified={leaveForReturnTo} onClose={() => setIsPhoneOpen(false)} />
            )}
        </div>
    );
};

export const LoginPage = () => {
    const startSignIn = useGuestCloudStore(state => state.startSignIn);
    const oneScreen = useOneScreenLoginEnabled();

    // ratchet-allow useEffect -- a sign-in that lands after this screen opens is one the person started
    useEffect(() => startSignIn(), [startSignIn]);

    return oneScreen ? <OneScreenLogin /> : <ClassicLoginPage />;
};

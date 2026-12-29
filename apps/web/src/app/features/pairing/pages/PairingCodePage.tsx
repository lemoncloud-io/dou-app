import { ChevronLeft, Loader2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router-dom';

import { AUTO_RENEWALS, formatPairingCode, formatRemaining } from '@chatic/feature-pairing';
import { runtime } from '@chatic/runtime-react';
import { Button, IconButton } from '@chatic/design-system-components-mobile';
import { ModalTopBar } from '@chatic/design-system-patterns-mobile';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { cn } from '@chatic/design-system-primitives';

import { useDevicePairingEnabled, useIsAccountGuest } from '../../../hooks';
import { canGoBackInApp } from '../../../navigation';
import { useLogoutCloudSession } from '../../../runtime/useLogoutCloudSession';
import { ROUTES } from '../../../routes/paths';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { PairingDoneView } from '../components/PairingDoneView';
import { useNow } from '../hooks';

interface ReturnState {
    returnTo?: string;
}

export const PairingCodePage = () => {
    const enabled = useDevicePairingEnabled();
    const isGuest = useIsAccountGuest();
    const [allowed] = useState(() => enabled && isGuest);
    const [inOwnCloud, setInOwnCloud] = useState(() => runtime.session.isInOwnCloudSession());
    if (!allowed) return <Navigate to={ROUTES.mypage.root} replace />;
    if (inOwnCloud) return <SignOutOfCloudFirst onSignedOut={() => setInOwnCloud(false)} />;
    return <PairingCodeScreen />;
};

const CodeScreenFrame = ({ onBack, children }: { onBack: () => void; children: ReactNode }) => {
    const { t } = useTranslation();
    return (
        <div className="flex h-full flex-col bg-background">
            <ModalTopBar
                leftSlot={
                    <IconButton
                        icon={<ChevronLeft size={24} aria-hidden />}
                        label={t('common.back')}
                        onClick={onBack}
                    />
                }
            />
            <div className="flex flex-1 flex-col overflow-y-auto">{children}</div>
            <SafeAreaBottomSpacer />
        </div>
    );
};

const SignOutOfCloudFirst = ({ onSignedOut }: { onSignedOut: () => void }) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { logoutCloudSession, isLoggingOutCloudSession } = useLogoutCloudSession();

    const signOut = async () => {
        try {
            await logoutCloudSession();
        } finally {
            if (!runtime.session.isInOwnCloudSession()) onSignedOut();
        }
    };

    return (
        <CodeScreenFrame onBack={() => navigate(-1)}>
            <div className="flex flex-col gap-6 px-6 pt-4" data-testid="pairing-in-cloud">
                <h1 className="text-display font-bold leading-[1.375] text-foreground">{t('pairing.code.title')}</h1>
                <p className="text-callout leading-[1.5] text-muted-foreground">{t('pairing.code.inCloud')}</p>
                <Button
                    size="lg"
                    fullWidth
                    loading={isLoggingOutCloudSession}
                    onClick={() => void signOut()}
                    data-testid="pairing-in-cloud-signout"
                >
                    {t('pairing.code.inCloudSignOut')}
                </Button>
            </div>
        </CodeScreenFrame>
    );
};

const PairingCodeScreen = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const navigate = useNavigateWithTransition();
    const { state, restart } = runtime.session.usePairingRequest();
    const now = useNow(state.phase === 'waiting');
    const renewals = useRef(0);

    useEffect(() => {
        if (state.phase !== 'expired' || renewals.current >= AUTO_RENEWALS) return;
        renewals.current += 1;
        restart();
    }, [state.phase, restart]);

    const renew = () => {
        renewals.current = 0;
        restart();
    };

    const start = () => {
        const { returnTo } = (location.state ?? {}) as ReturnState;
        if (returnTo && canGoBackInApp()) navigate(-2);
        else navigate(ROUTES.home, { replace: true, transition: true, direction: 'back' });
    };

    if (state.phase === 'done') {
        return (
            <PairingDoneView
                target={state.target}
                targets={state.targets}
                approverName={state.approverName}
                onStart={start}
            />
        );
    }

    const showsCode = state.phase === 'waiting' || state.phase === 'expired';
    const stopped = state.phase === 'expired' && renewals.current >= AUTO_RENEWALS;

    return (
        <CodeScreenFrame onBack={() => navigate(-1)}>
            <div className="flex flex-col gap-2 px-6 pt-4">
                <h1 className="text-display font-bold leading-[1.375] text-foreground">{t('pairing.code.title')}</h1>
                <p className="text-callout leading-[1.5] text-muted-foreground">{t('pairing.code.instruction')}</p>
            </div>

            <div className="flex flex-col items-center gap-4 px-6 pt-7" data-testid="pairing-code-screen">
                {(state.phase === 'requesting' || state.phase === 'applying') && (
                    <div className="flex h-[220px] flex-col items-center justify-center gap-3 text-muted-foreground">
                        <Loader2 className="animate-spin" size={28} aria-hidden />
                        <p className="text-footnote">
                            {state.phase === 'requesting' ? t('pairing.code.requesting') : t('pairing.code.applying')}
                        </p>
                    </div>
                )}

                {showsCode && (
                    <>
                        <div
                            role="img"
                            aria-label={t('pairing.code.qrLabel')}
                            className={cn(
                                'rounded-2xl border border-border bg-white p-[18px]',
                                state.phase === 'expired' && 'opacity-30'
                            )}
                        >
                            <QRCodeSVG value={state.code} size={184} level="M" data-testid="pairing-qr" />
                        </div>
                        <div className="flex flex-col items-center gap-1">
                            <span className="text-caption text-muted-foreground">{t('pairing.code.codeLabel')}</span>
                            <span
                                className={cn(
                                    'text-[26px] font-bold tracking-[0.15em] text-foreground',
                                    state.phase === 'expired' && 'text-muted-foreground line-through'
                                )}
                                data-testid="pairing-code"
                            >
                                {formatPairingCode(state.code, ' ')}
                            </span>
                            {state.phase === 'waiting' && (
                                <span className="text-caption text-muted-foreground" data-testid="pairing-remaining">
                                    {t('pairing.code.renewsIn', { time: formatRemaining(state.expiredAt - now) })}
                                </span>
                            )}
                        </div>
                        {stopped && (
                            <Outcome
                                message={t('pairing.code.expired')}
                                action={t('pairing.code.newCode')}
                                onAction={renew}
                            />
                        )}
                    </>
                )}

                {state.phase === 'denied' && (
                    <Outcome message={t('pairing.code.denied')} action={t('pairing.code.newCode')} onAction={renew} />
                )}
                {state.phase === 'lost' && (
                    <Outcome message={t('pairing.code.lost')} action={t('pairing.code.startOver')} onAction={renew} />
                )}
                {state.phase === 'failed' && (
                    <Outcome message={t('pairing.code.failed')} action={t('pairing.code.retry')} onAction={renew} />
                )}
            </div>

            <div className="flex-1" />
            <div className="mx-5 mt-8 mb-8 flex flex-col gap-1.5 rounded-xl bg-muted px-4 py-3.5">
                <span className="text-footnote font-bold text-foreground">{t('pairing.code.decideTitle')}</span>
                <span className="text-caption leading-[1.55] text-muted-foreground">
                    {t('pairing.code.decideBody')}
                </span>
            </div>
        </CodeScreenFrame>
    );
};

const Outcome = ({ message, action, onAction }: { message: string; action: string; onAction: () => void }) => (
    <div className="flex flex-col items-center gap-4 pt-2 text-center" data-testid="pairing-outcome">
        <p className="text-callout leading-[1.5] text-foreground">{message}</p>
        <Button onClick={onAction}>{action}</Button>
    </div>
);

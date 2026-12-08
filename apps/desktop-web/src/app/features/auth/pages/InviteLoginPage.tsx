import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { cn, Button } from '@chatic/design-system-primitives';
import { runtime } from '@chatic/runtime-react';

import { AuthCard } from '../components';
import { useInviteLogin } from '../hooks/useInviteLogin';
import { needsInvitePhoneCheck, useInvitePhoneCheckEnabled } from '../hooks/useInvitePhoneCheck';
import { InvitePhoneCheck } from '../components/InvitePhoneCheck';
import { useSignOutGuest } from '../hooks/useSignOutGuest';
import { useInviteLoginPageStore } from '../stores';
import { inviteLoginErrorText } from '../utils';

const STEP_NUMBER = { paste: 1, preview: 2, entering: 3 } as const;

export const InviteLoginPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { isAuthenticated } = runtime.session.useSessionAuth();
    const { preview: lookUp, enter, enterVerified } = useInviteLogin();
    const phoneCheckEnabled = useInvitePhoneCheckEnabled();
    const signOutGuest = useSignOutGuest();
    const {
        code,
        step,
        preview,
        createdGuest,
        isSubmitting,
        error,
        done,
        setCode,
        start,
        resolvePreview,
        beginEnter,
        finish,
        backToPaste,
        release,
    } = useInviteLoginPageStore();

    const leave = () => {
        release();
        if (createdGuest) {
            void signOutGuest();
            return;
        }
        navigate(isAuthenticated ? '/' : '/auth/welcome');
    };

    useEffect(() => {
        if (!done || !isAuthenticated) return;
        release();
        navigate('/');
    }, [done, isAuthenticated, release, navigate]);

    const handlePaste = (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        const attempt = start();
        void lookUp(code).then(result => resolvePreview(attempt, result));
    };

    const handleJoin = () => {
        if (isSubmitting || !preview) return;
        beginEnter();
        void enter(preview).then(finish);
    };

    const errorBlock = error && (
        <div id="invite-code-error" role="alert" className="flex flex-col gap-1">
            <p className="text-callout text-destructive">{inviteLoginErrorText(error, t)}</p>
            {error.kind === 'server' && error.message && (
                <p className="break-all font-mono text-caption text-muted-foreground">{error.message}</p>
            )}
        </div>
    );

    return (
        <AuthCard
            title={step === 'paste' ? t('auth.invite.title') : t('auth.invite.preview.title')}
            subtitle={step === 'paste' ? t('auth.invite.subtitle') : t('auth.invite.preview.subtitle')}
            progress={{ current: STEP_NUMBER[step], total: 3 }}
            onBack={
                step === 'paste' ? (isSubmitting ? undefined : leave) : step === 'preview' ? backToPaste : undefined
            }
        >
            <div
                key={step === 'paste' ? 'paste' : 'preview'}
                className="flex flex-col gap-5 duration-200 animate-in fade-in slide-in-from-right-4 motion-reduce:animate-none"
            >
                {step === 'paste' ? (
                    <form onSubmit={handlePaste} className="flex flex-col gap-5">
                        <label htmlFor="invite-code" className="sr-only">
                            {t('auth.invite.placeholder')}
                        </label>
                        <input
                            id="invite-code"
                            autoFocus
                            value={code}
                            onChange={e => setCode(e.target.value)}
                            placeholder={t('auth.invite.placeholder')}
                            aria-label={t('auth.invite.placeholder')}
                            disabled={isSubmitting}
                            aria-invalid={error ? true : undefined}
                            aria-describedby={error ? 'invite-code-error' : undefined}
                            className={cn(
                                'focus-ring h-14 rounded-xl border bg-background px-4 text-center text-body text-foreground outline-none transition-colors',
                                'border-control-border focus:border-focus-border disabled:opacity-50'
                            )}
                        />
                        {errorBlock}
                        <Button type="submit" size="lg" disabled={isSubmitting || !code.trim()}>
                            {isSubmitting ? t('auth.invite.checking') : t('auth.invite.continue')}
                        </Button>
                        {import.meta.env.DEV && (
                            <Button variant="link" size="sm" onClick={() => navigate('/auth/debug')}>
                                {t('auth.debug.link')}
                            </Button>
                        )}
                    </form>
                ) : (
                    <>
                        <div className="flex flex-col gap-1 rounded-lg border border-border bg-background px-4 py-3">
                            {preview?.placeName ? (
                                <>
                                    <p className="text-headline font-semibold text-foreground">{preview.placeName}</p>
                                    {preview.inviterName && (
                                        <p className="text-callout text-muted-foreground">
                                            {t('auth.invite.preview.invitedBy', { name: preview.inviterName })}
                                        </p>
                                    )}
                                </>
                            ) : (
                                <p className="text-callout text-muted-foreground">
                                    {t('auth.invite.preview.noDetails')}
                                </p>
                            )}
                        </div>
                        {errorBlock}
                        {preview && needsInvitePhoneCheck(preview, phoneCheckEnabled) ? (
                            <InvitePhoneCheck
                                preview={preview}
                                enterVerified={async (previewed, acceptToken) => {
                                    await enterVerified(previewed, acceptToken);
                                    finish(null);
                                }}
                            />
                        ) : (
                            <Button size="lg" onClick={handleJoin} disabled={isSubmitting}>
                                {step === 'entering' ? t('auth.invite.preview.joining') : t('auth.invite.preview.join')}
                            </Button>
                        )}
                    </>
                )}
            </div>
        </AuthCard>
    );
};

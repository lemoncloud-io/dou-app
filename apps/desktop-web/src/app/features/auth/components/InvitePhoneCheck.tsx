import { useTranslation } from 'react-i18next';

import { Button, Input } from '@chatic/design-system-primitives';
import { runtime } from '@chatic/runtime-react';

import { useInvitePhoneCheck } from '../hooks/useInvitePhoneCheck';
import type { InvitePreview } from '../hooks/useInviteLogin';

const FIELD_ERROR: Partial<Record<runtime.session.InviteAcceptFailure, string>> = {
    otpWrong: 'auth.invite.verify.error.otpWrong',
    otpExpired: 'auth.invite.verify.error.tokenExpired',
    otpResend: 'auth.invite.verify.error.otpResend',
    otpCooldown: 'auth.invite.verify.error.otpResend',
    otpLocked: 'auth.invite.verify.error.otpLocked',
    tokenExpired: 'auth.invite.verify.error.tokenExpired',
};

const DIALOG_KEYS = new Set([
    'expired',
    'ownCloud',
    'phoneMismatch',
    'retryAccept',
    'cloudGone',
    'updateApp',
    'accountMismatch',
    'memberConflict',
]);

interface InvitePhoneCheckProps {
    preview: InvitePreview;
    enterVerified: (preview: InvitePreview, acceptToken?: string) => Promise<void>;
}

export const InvitePhoneCheck = ({ preview, enterVerified }: InvitePhoneCheckProps) => {
    const { t } = useTranslation();
    const check = useInvitePhoneCheck(preview, enterVerified);
    const { state } = check;
    const failure = state.failure;
    const fieldError = failure ? FIELD_ERROR[failure] : undefined;
    const blocking = failure && !fieldError ? (DIALOG_KEYS.has(failure) ? failure : 'generic') : null;
    const codeSent = state.step === 'code' || state.step === 'accepting';

    return (
        <div className="flex flex-col gap-3" data-testid="invite-phone-check">
            <p className="text-callout text-foreground">{t('auth.invite.verify.title')}</p>
            {check.last4 && (
                <p className="text-caption text-muted-foreground">
                    {t('auth.invite.verify.subtitle', { last4: check.last4 })}
                </p>
            )}
            <div className="flex gap-2">
                <Input
                    value={check.phone}
                    onChange={e => check.setPhone(e.target.value)}
                    inputMode="tel"
                    aria-label={t('auth.invite.verify.phoneLabel')}
                    placeholder={t('auth.invite.verify.phoneLabel')}
                    disabled={check.busy}
                />
                <Button
                    type="button"
                    variant="outline"
                    disabled={check.busy || !check.phoneMatches}
                    onClick={() => void (codeSent ? check.resendCode() : check.sendCode())}
                >
                    {t(codeSent ? 'auth.invite.verify.resend' : 'auth.invite.verify.send')}
                </Button>
            </div>
            {codeSent && (
                <Input
                    value={check.otp}
                    onChange={e => check.setOtp(e.target.value)}
                    inputMode="numeric"
                    aria-label={t('auth.invite.verify.codeLabel')}
                    placeholder={t('auth.invite.verify.codeLabel')}
                    disabled={check.busy}
                />
            )}
            {fieldError && (
                <p role="alert" className="text-callout text-destructive">
                    {t(fieldError, { count: runtime.session.INVITE_ACCEPT_MAX_OTP_MISSES })}
                </p>
            )}
            {blocking && (
                <div role="alert" className="flex flex-col gap-1">
                    <p className="text-callout font-semibold text-destructive">
                        {t(`auth.invite.verify.dialog.${blocking}.title`)}
                    </p>
                    <p className="text-callout text-muted-foreground">
                        {t(`auth.invite.verify.dialog.${blocking}.description`)}
                    </p>
                </div>
            )}
            {failure === 'retryAccept' ? (
                <Button size="lg" disabled={check.busy} onClick={() => void check.retryAccept()}>
                    {t('auth.invite.verify.retry')}
                </Button>
            ) : (
                <Button
                    size="lg"
                    disabled={
                        check.busy ||
                        !codeSent ||
                        check.otp.length !== 6 ||
                        failure === 'otpLocked' ||
                        failure === 'tokenExpired'
                    }
                    onClick={() => void check.confirm()}
                >
                    {t('auth.invite.verify.confirm')}
                </Button>
            )}
        </div>
    );
};

import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import {
    isValidMobileNumber,
    readInternationalInput,
    rememberCountry,
    resolveDefaultCountry,
    toE164,
    type PhoneCountry,
} from '@chatic/format/phone';
import { useOtpExpiryCountdown } from '@chatic/design-system-components';

import type { PhoneVerifyFieldsState, PhoneVerifySubmitState } from '../../../auth/hooks/usePhoneVerify';
import { VERIFICATION_CODE_LENGTH } from '../../../../utils';
import { isDevBuild } from '../../../../utils/buildEnv';

const PHONE_INPUT_MAX = 20;
const DEV_BYPASS_CODE = '#';

type AcceptTokenReply = Awaited<ReturnType<runtime.data.PageRepositories['auth']['issueInviteAcceptToken']>> & {
    linkable?: boolean;
};
type WireCountry = Parameters<runtime.data.PageRepositories['auth']['issueInviteAcceptToken']>[0]['countryCode'];
const RESEND_LIMIT = 5;

export interface InviteAcceptVerifyOptions {
    cloudId?: string;
    last4?: string;
    signedIn: boolean;
    verify: boolean;
    accept: (acceptToken?: string, linkable?: boolean) => Promise<void>;
}

export interface InviteAcceptVerifyController {
    state: runtime.session.InviteAcceptState;
    fields: PhoneVerifyFieldsState;
    submit: PhoneVerifySubmitState;
    verifiedPhone?: { national: string; country: PhoneCountry };
    failedDuringVerify: boolean;
    start: () => Promise<void>;
    retryAccept: () => Promise<void>;
    retryVerify: () => void;
    verifyAgain: () => void;
    dismissFailure: () => void;
}

const OTP_ERROR_KEYS: Partial<Record<runtime.session.InviteAcceptFailure, string>> = {
    otpWrong: 'inviteAcceptVerify.error.otpWrong',
    otpExpired: 'phoneVerify.codeExpired',
    otpResend: 'inviteAcceptVerify.error.otpResend',
    otpCooldown: 'phoneVerify.cooldown',
    otpLocked: 'inviteAcceptVerify.error.otpLocked',
    tokenExpired: 'inviteAcceptVerify.error.tokenExpired',
};

export const useInviteAcceptVerify = (options: InviteAcceptVerifyOptions): InviteAcceptVerifyController => {
    const { t } = useTranslation();
    const { auth } = runtime.data.useRuntimeRepositories();
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const [state, setState] = useState<runtime.session.InviteAcceptState>({ step: 'confirm', otpMisses: 0 });
    const [phoneInput, setPhoneInput] = useState('');
    const [phoneError, setPhoneError] = useState('');
    const [country, setCountry] = useState<PhoneCountry | null>(resolveDefaultCountry);
    const [sentWith, setSentWith] = useState<{ national: string; country: PhoneCountry } | null>(null);
    const [otp, setOtp] = useState('');
    const [expiredAt, setExpiredAt] = useState<number | undefined>(undefined);
    const [resendCount, setResendCount] = useState(0);
    const otpEditedSinceResendRef = useRef(false);
    const [limit, setLimit] = useState<'resend' | 'extend' | null>(null);
    const [busy, setBusy] = useState<'idle' | 'sending' | 'verifying'>('idle');
    const [failedDuringVerify, setFailedDuringVerify] = useState(false);
    const tokenIssuedRef = useRef(false);
    const linkableRef = useRef<boolean | undefined>(undefined);
    const [devDryRun, setDevDryRun] = useState(false);
    const [devSlack, setDevSlack] = useState(false);
    const devRef = useRef({ devDryRun, devSlack });
    devRef.current = { devDryRun, devSlack };

    const flowRef = useRef<runtime.session.InviteAcceptFlow | null>(null);
    const flow = useMemo(
        () =>
            (flowRef.current = runtime.session.createInviteAcceptFlow(
                {
                    sendCode: async ({ phone, countryCode, resend }) => {
                        const { devDryRun: dryRun, devSlack: slack } = devRef.current;
                        const sent = await auth.sendInviteAcceptCode({
                            phone,
                            countryCode: countryCode as WireCountry,
                            resend,
                            ...(dryRun ? { dryRun: true } : undefined),
                            ...(slack ? { slack: true, sms: false } : undefined),
                        });
                        setExpiredAt(sent.expiredAt);
                        return sent;
                    },
                    issueToken: async input => {
                        const token: AcceptTokenReply = await auth.issueInviteAcceptToken({
                            ...input,
                            countryCode: input.countryCode as WireCountry,
                        });
                        tokenIssuedRef.current = true;
                        linkableRef.current = token.linkable;
                        return token;
                    },
                    accept: ({ acceptToken }) =>
                        optionsRef.current.accept(acceptToken, acceptToken ? linkableRef.current : undefined),
                },
                {
                    invite: { cloudId: options.cloudId, last4: options.last4 },
                    signedIn: options.signedIn,
                    verify: options.verify,
                }
            )),
        [auth, options.cloudId, options.last4, options.signedIn, options.verify]
    );

    const run = async (step: () => Promise<runtime.session.InviteAcceptState>, mode: 'sending' | 'verifying') => {
        setBusy(mode);
        try {
            const next = await step();
            setState({ ...next });
            if (next.failure) {
                logger.warn('invite.accept_verify_failed', next.failure, { data: { step: next.step } });
            }
            return next;
        } finally {
            setBusy('idle');
        }
    };

    const wirePhone = toE164(phoneInput, country);
    const countdown = useOtpExpiryCountdown(expiredAt);
    const isExpired = countdown?.isExpired ?? false;
    const codeSent = expiredAt !== undefined;
    const isBusy = busy !== 'idle' || state.step === 'accepting';

    const resetCode = () => {
        setExpiredAt(undefined);
        setSentWith(null);
        setOtp('');
    };

    const handlePhoneChange = (value: string) => {
        const next = value.slice(0, PHONE_INPUT_MAX);
        const international = readInternationalInput(next);
        if (international) {
            setCountry(international.country);
            rememberCountry(international.country);
            setPhoneInput(international.national);
        } else {
            setPhoneInput(next);
        }
        setPhoneError('');
        resetCode();
    };

    const handleSend = async () => {
        if (!country || !isValidMobileNumber(phoneInput, country)) {
            setPhoneError(t('phoneVerify.phoneInvalidFormat'));
            return;
        }
        const last4 = optionsRef.current.last4;
        if (last4 && !wirePhone.endsWith(last4)) {
            setPhoneError(t('phoneVerify.inviteMismatch'));
            return;
        }
        setPhoneError('');
        setFailedDuringVerify(true);
        const next = await run(() => flow.sendCode(wirePhone, country), 'sending');
        if (next.step === 'code' && !next.failure) {
            setSentWith({ national: phoneInput, country });
            setOtp('');
        }
    };

    const handleResend = async (origin: 'resend' | 'extend') => {
        if (resendCount >= RESEND_LIMIT) {
            setLimit(origin);
            return;
        }
        setFailedDuringVerify(true);
        otpEditedSinceResendRef.current = false;
        const next = await run(() => flow.resendCode(), 'sending');
        if (!next.failure) {
            if (!otpEditedSinceResendRef.current) setOtp('');
            setResendCount(count => count + 1);
        }
    };

    const handleConfirm = async () => {
        tokenIssuedRef.current = false;
        await run(() => flow.confirmCode(otp), 'verifying');
        setFailedDuringVerify(!tokenIssuedRef.current);
    };

    const isLockedOut = state.failure === 'otpLocked' || state.failure === 'tokenExpired';

    const handleDevBypass = async () => {
        if (!isDevBuild() || !codeSent || isBusy || isLockedOut) return;
        setOtp('');
        await run(() => flow.confirmCode(DEV_BYPASS_CODE), 'verifying');
    };

    const codeErrorKey = state.failure ? OTP_ERROR_KEYS[state.failure] : undefined;
    const codeError = codeErrorKey
        ? t(codeErrorKey, { count: RESEND_LIMIT })
        : isExpired
          ? t('phoneVerify.codeExpired')
          : '';

    return {
        state,
        verifiedPhone: sentWith ?? undefined,
        failedDuringVerify,
        start: async () => {
            setFailedDuringVerify(false);
            await run(() => flow.begin(), 'verifying');
        },
        retryAccept: async () => {
            setFailedDuringVerify(false);
            setState(current => ({ ...current, failure: undefined, step: 'accepting' }));
            await run(() => flow.retryAccept(), 'verifying');
        },
        retryVerify: () =>
            setState(current => ({
                ...current,
                failure: undefined,
                step: current.step === 'failed' ? (codeSent ? 'code' : 'phone') : current.step,
            })),
        verifyAgain: () => {
            resetCode();
            setState(current => ({ ...current, failure: undefined, step: 'phone', acceptToken: undefined }));
        },
        dismissFailure: () => setState(current => ({ ...current, failure: undefined })),
        fields: {
            phoneInput,
            phoneError,
            onPhoneChange: handlePhoneChange,
            country,
            onCountryChange: next => {
                setCountry(next);
                rememberCountry(next);
                setPhoneError('');
                resetCode();
            },
            canRequestCode: isValidMobileNumber(phoneInput, country) && !codeSent && !isBusy,
            onRequestCode: () => void handleSend(),
            otp,
            onOtpChange: value => {
                otpEditedSinceResendRef.current = true;
                setOtp(value.replace(/\D/g, '').slice(0, VERIFICATION_CODE_LENGTH));
                if (state.failure && runtime.session.isOtpFailure(state.failure)) {
                    setState(current => ({ ...current, failure: undefined }));
                }
            },
            codeSent,
            codeError,
            codeDescription: t('phoneVerify.digitsOnly'),
            countdown,
            isBusy,
            onResend: origin => void handleResend(origin),
            limit,
            onDismissLimit: () => setLimit(null),
            showDevSwitches: isDevBuild(),
            canDevBypass: isDevBuild() && codeSent && !isBusy && !isExpired && !isLockedOut,
            onDevBypass: () => void handleDevBypass(),
            devDryRun,
            onDevDryRunChange: setDevDryRun,
            devSlack,
            onDevSlackChange: setDevSlack,
        },
        submit: {
            isRetry: false,
            disabled: otp.length !== VERIFICATION_CODE_LENGTH || isBusy || isExpired || isLockedOut,
            loading: busy === 'verifying' || state.step === 'accepting',
            onSubmit: () => void handleConfirm(),
        },
    };
};

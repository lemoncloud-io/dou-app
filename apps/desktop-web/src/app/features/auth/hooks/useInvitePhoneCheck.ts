import { useMemo, useRef, useState } from 'react';

import { runtime } from '@chatic/runtime-react';
import { isValidMobileNumber, resolveDefaultCountry, toE164, type PhoneCountry } from '@chatic/format/phone';

import type { InvitePreview } from './useInviteLogin';

type WireCountry = Parameters<runtime.data.PageRepositories['auth']['issueInviteAcceptToken']>[0]['countryCode'];

export const useInvitePhoneCheckEnabled = (): boolean =>
    runtime.settings.useConfigValue<boolean>('feature.auth.inviteAcceptPhoneVerify') === true;

export const needsInvitePhoneCheck = (preview: InvitePreview | null, enabled: boolean): boolean =>
    runtime.session.needsInvitePhoneVerify(
        preview?.info ? { cloudId: preview.info.cloudId, last4: preview.info.last4 } : undefined,
        enabled
    );

export const useInvitePhoneCheck = (
    preview: InvitePreview,
    enterVerified: (preview: InvitePreview, acceptToken?: string) => Promise<void>
) => {
    const { auth } = runtime.data.useRuntimeRepositories();
    const [country] = useState<PhoneCountry | null>(resolveDefaultCountry);
    const [phone, setPhone] = useState('');
    const [otp, setOtp] = useState('');
    const [busy, setBusy] = useState(false);
    const [state, setState] = useState<runtime.session.InviteAcceptState>({ step: 'phone', otpMisses: 0 });
    const previewRef = useRef(preview);
    previewRef.current = preview;

    const flow = useMemo(
        () =>
            runtime.session.createInviteAcceptFlow(
                {
                    sendCode: ({ phone: wire, countryCode, resend }) =>
                        auth.sendInviteAcceptCode({ phone: wire, countryCode: countryCode as WireCountry, resend }),
                    issueToken: input =>
                        auth.issueInviteAcceptToken({ ...input, countryCode: input.countryCode as WireCountry }),
                    accept: ({ acceptToken }) => enterVerified(previewRef.current, acceptToken),
                },
                {
                    invite: { cloudId: preview.info?.cloudId, last4: preview.info?.last4 },
                    signedIn: false,
                    verify: true,
                }
            ),
        [auth, enterVerified, preview.info?.cloudId, preview.info?.last4]
    );

    const run = async (step: () => Promise<runtime.session.InviteAcceptState>) => {
        setBusy(true);
        try {
            setState({ ...(await step()) });
        } finally {
            setBusy(false);
        }
    };

    const wire = toE164(phone, country);
    const last4 = preview.info?.last4;

    return {
        state,
        busy,
        last4,
        phone,
        otp,
        setPhone: (value: string) => setPhone(value.replace(/[^\d+]/g, '').slice(0, 20)),
        setOtp: (value: string) => setOtp(value.replace(/\D/g, '').slice(0, 6)),
        phoneMatches: !!country && isValidMobileNumber(phone, country) && (!last4 || wire.endsWith(last4)),
        sendCode: () => run(() => flow.sendCode(wire, country ?? undefined)),
        resendCode: () => run(() => flow.resendCode()),
        confirm: () => run(() => flow.confirmCode(otp)),
        retryAccept: () => run(() => flow.retryAccept()),
    };
};

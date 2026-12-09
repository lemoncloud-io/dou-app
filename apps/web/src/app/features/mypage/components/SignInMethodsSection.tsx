import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { runtime } from '@chatic/runtime-react';
import { Button } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';

import { useLinkedAccounts } from '../../../hooks';
import { PhoneVerifySheet } from '../../auth/components/PhoneVerifySheet';
import { InfoHint } from '../../invite/components/InfoHint';
import { useSocialLinks } from '../hooks';
import { attachRowState, attachedMethods, type SignInMethod } from '../lib/signInMethods';
import { AccountLogoutDialog } from './LogoutDialog';
import { SignInAttachSheet, type AttachPhase } from './SignInAttachSheet';
import { AppleIcon, GoogleIcon } from './SocialProviderIcons';

const ICON: Record<SignInMethod, ReactNode> = {
    google: <GoogleIcon />,
    apple: <AppleIcon />,
    phone: (
        <span aria-hidden className="text-[13px] font-bold text-foreground">
            #
        </span>
    ),
};

type Flow = { method: SignInMethod; phase: AttachPhase | 'phone' } | null;

export const SignInMethodsSection = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const linked = useLinkedAccounts();
    const { attachProvider } = useSocialLinks();
    const [flow, setFlow] = useState<Flow>(null);
    const [busy, setBusy] = useState(false);
    const [logoutOpen, setLogoutOpen] = useState(false);

    if (linked.social === 'unknown' || linked.phone === 'unknown') return null;

    const providerSignIn = runtime.signIn.providerSignIn;
    const offersApple = providerSignIn ? providerSignIn.providers.includes('apple') : true;
    const methods: SignInMethod[] = [
        'google',
        ...(offersApple || linked.socialProvider?.toLowerCase() === 'apple' ? (['apple'] as const) : []),
        'phone',
    ];
    const name = (method: SignInMethod) => t(`mypage.accountScreens.signIns.method.${method}`);

    const continueAttach = async (method: SignInMethod) => {
        if (method === 'phone') return setFlow({ method, phase: 'phone' });
        setBusy(true);
        try {
            const outcome = await attachProvider(method);
            if (outcome === 'linked') return setFlow({ method, phase: 'done' });
            if (outcome === 'elsewhere') return setFlow({ method, phase: 'blocked' });
            if (outcome === 'cancelled') return;
            setFlow(null);
            toast({ title: t('mypage.accountScreens.signIns.failed'), variant: 'destructive' });
        } finally {
            setBusy(false);
        }
    };

    const rowFor = (method: SignInMethod) => {
        const state = attachRowState(method, linked, !!providerSignIn);
        const subtitle =
            state.kind === 'attached'
                ? state.hint
                    ? t('mypage.accountScreens.signIns.phoneHint', { last4: state.hint })
                    : undefined
                : state.kind === 'otherSocial'
                  ? t('mypage.accountScreens.signIns.otherSocial', { provider: name(state.provider) })
                  : state.kind === 'mobileOnly'
                    ? t('mypage.accountScreens.signIns.mobileOnly')
                    : t('mypage.accountScreens.signIns.notAttached');
        const trailing =
            state.kind === 'attached' ? (
                <span className="text-[13px] font-medium text-foreground">
                    {t('mypage.accountScreens.signIns.attached')}
                </span>
            ) : state.kind === 'attachable' ? (
                <Button
                    tone="black"
                    size="sm"
                    data-testid={`sign-in-attach-${method}`}
                    onClick={() => setFlow({ method, phase: 'before' })}
                >
                    {t('mypage.accountScreens.signIns.attach')}
                </Button>
            ) : undefined;

        return (
            <ListRow
                key={method}
                data-testid={`sign-in-row-${method}`}
                leading={
                    <span className="flex size-8 items-center justify-center rounded-full bg-muted">
                        {ICON[method]}
                    </span>
                }
                title={name(method)}
                subtitle={subtitle}
                trailing={trailing}
            />
        );
    };

    const attached = attachedMethods(linked);

    return (
        <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1 px-1">
                <p className="break-keep text-[15px] leading-[23px] text-foreground">
                    {t('mypage.accountScreens.signIns.intro')}
                </p>
                <p className="break-keep text-[13px] leading-[19px] text-description">
                    {t('mypage.accountScreens.signIns.introHint')}
                </p>
            </div>

            <MenuCard>{methods.map(rowFor)}</MenuCard>

            <div className="flex items-center gap-1 px-1">
                <span className="text-[13px] text-description">{t('mypage.accountScreens.signIns.blockedLabel')}</span>
                <InfoHint
                    label={t('mypage.accountScreens.signIns.blockedInfoLabel')}
                    text={t('mypage.accountScreens.signIns.blockedInfo')}
                    className="size-7"
                />
            </div>

            {flow && flow.phase !== 'phone' && (
                <SignInAttachSheet
                    method={flow.method}
                    phase={flow.phase}
                    attached={
                        flow.phase === 'done' && !attached.includes(flow.method) ? [...attached, flow.method] : attached
                    }
                    busy={busy}
                    onContinue={() => void continueAttach(flow.method)}
                    onSwitch={() => {
                        setFlow(null);
                        setLogoutOpen(true);
                    }}
                    onClose={() => setFlow(null)}
                />
            )}
            {flow?.phase === 'phone' && (
                <PhoneVerifySheet
                    mode="link"
                    onVerified={() => setFlow({ method: 'phone', phase: 'done' })}
                    onClose={() => setFlow(null)}
                />
            )}
            <AccountLogoutDialog open={logoutOpen} onClose={() => setLogoutOpen(false)} />
        </div>
    );
};

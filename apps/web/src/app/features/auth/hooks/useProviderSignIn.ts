import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import type { AppMessageData, OAuthCodeResult, OAuthLoginResult } from '@chatic/bridge-messages';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

export type SignInProvider = 'google' | 'apple';

const STALE_START_CODES = new Set(['EXPIRED', 'NOT_STARTED']);

export const signInFailureDescriptionKey = (error: unknown) => {
    const code = (error as { code?: unknown } | null)?.code as string;
    if (STALE_START_CODES.has(code)) return 'mypageLogin.oauthStale';
    if (code === 'OTHER_STAGE') return 'mypageLogin.oauthOtherStage';
    return 'mypageLogin.errorDescription';
};

const carriesRelayCode = (result: OAuthLoginResult): result is OAuthCodeResult =>
    typeof (result as Partial<OAuthCodeResult>).code === 'string';

export const useProviderSignIn = (onSignedIn: () => void) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const providerSignIn = runtime.signIn.providerSignIn;
    const { mutateAsync: signInWithToken } = runtime.session.useLoginRelaySocial();
    const [pending, setPending] = useState<SignInProvider | null>(null);
    const onSignedInRef = useRef(onSignedIn);
    onSignedInRef.current = onSignedIn;

    const fail = (error: unknown) => {
        setPending(null);
        logger.error('auth.provider_sign_in_failed', 'provider sign-in failed', { error });
        toast({
            title: t('mypageLogin.error'),
            description: t(signInFailureDescriptionKey(error)),
            variant: 'destructive',
        });
    };

    const finish = async (message: AppMessageData<'OnOAuthLogin'>) => {
        if (!message.success) return fail(message.error);
        const result = message.data.result;
        if (!result) {
            setPending(null);
            logger.warn('auth.provider_sign_in_empty', 'native sign-in closed with no credential');
            return;
        }
        try {
            if (carriesRelayCode(result)) {
                await runtime.session.createCredentialsByProvider(result.provider, result.code, {
                    linkCurrentSession: true,
                });
            } else {
                await signInWithToken({ body: result, provider: result.provider });
            }
            setPending(null);
            onSignedInRef.current();
        } catch (error) {
            fail(error);
        }
    };
    const finishRef = useRef(finish);
    finishRef.current = finish;

    // ratchet-allow useEffect -- subscribes to the native sign-in result for this prompt's lifetime
    useEffect(() => providerSignIn?.onResult(message => void finishRef.current(message)), [providerSignIn]);

    return {
        offersGoogle: providerSignIn !== null,
        offersApple: providerSignIn?.providers.includes('apple') ?? false,
        pending,
        start: (provider: SignInProvider) => {
            if (!providerSignIn) return;
            setPending(provider);
            providerSignIn.start(provider);
        },
    };
};

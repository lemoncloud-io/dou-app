import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';

import { useLinkAccount, useLinkedAccounts, type SocialAccountTokens } from '../../../hooks';
import { getSocketErrorCode, toError } from '../../../utils/errors';

export type SocialProvider = 'google' | 'apple';

export type SocialAttachOutcome = 'linked' | 'elsewhere' | 'typeLinked' | 'failed' | 'cancelled' | 'mobileOnly';

const LINK_NOTICE: Record<SocialAttachOutcome, { key: string; variant?: 'destructive' } | null> = {
    linked: { key: 'mypage.accountInfo.social.linkSuccess' },
    elsewhere: { key: 'mypage.accountInfo.social.alreadyLinkedElsewhere', variant: 'destructive' },
    typeLinked: { key: 'mypage.accountInfo.social.typeAlreadyLinked', variant: 'destructive' },
    failed: { key: 'mypage.accountInfo.social.linkFailed', variant: 'destructive' },
    cancelled: null,
    mobileOnly: { key: 'mypage.accountInfo.social.mobileOnly' },
};

export const useSocialLinks = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const { verifySocial, confirmSocial, isLinkingSocial } = useLinkAccount();
    const linked = useLinkedAccounts();

    const isLinked = useCallback(
        (provider: SocialProvider) => linked.social === 'linked' && linked.socialProvider === provider,
        [linked.social, linked.socialProvider]
    );

    const attachProvider = useCallback(
        async (provider: SocialProvider): Promise<SocialAttachOutcome> => {
            const providerSignIn = runtime.signIn.providerSignIn;
            if (!providerSignIn) return 'mobileOnly';

            try {
                const result = await providerSignIn.credential(provider);

                if (!result) return 'cancelled';

                const tokens = { ...(result as Record<string, unknown>), provider } as SocialAccountTokens;

                const check = await verifySocial(tokens);
                if (!check.linkable) return check.reason === 'type-linked' ? 'typeLinked' : 'elsewhere';

                await confirmSocial(tokens);
                return 'linked';
            } catch (e) {
                logger.error('AUTH', '[useSocialLinks] link-account (social) failed', { error: toError(e) });
                const code = getSocketErrorCode(e);
                return code === 409 ? 'elsewhere' : code === 403 ? 'typeLinked' : 'failed';
            }
        },
        [confirmSocial, verifySocial]
    );

    const linkProvider = useCallback(
        async (provider: SocialProvider) => {
            const outcome = await attachProvider(provider);
            const notice = LINK_NOTICE[outcome];
            if (notice) toast({ title: t(notice.key), variant: notice.variant });
        },
        [attachProvider, t, toast]
    );

    return {
        isLinked,
        linkProvider,
        attachProvider,
        isLinking: isLinkingSocial,
        socialState: linked.social,
    };
};

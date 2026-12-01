import { runtime } from '@chatic/runtime-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@chatic/design-system-primitives';

import { AuthCard } from '../components';
import { useSocialLogin } from '../hooks';
import { buildAppDeeplink, buildCliLoopbackUrl, buildOAuthDeeplink, CLI_APP } from '../utils';
import { tabStore } from '../../../storage';

const HANDOFF_SENT_KEY = 'chatic-oauth-handoff-sent';

export const OAuthResponsePage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const { completeFromHandoff, isError } = useSocialLogin();
    const ranRef = useRef(false);
    const [deeplink, setDeeplink] = useState<string | null>(null);
    const [sentToCli, setSentToCli] = useState(false);

    const code = params.get('code') ?? '';
    const provider = params.get('provider') || 'google';
    const nonce = params.get('nonce') ?? '';
    const app = params.get('app');
    const isComplete = code.length > 0 && nonce.length > 0;
    const forCli = app === CLI_APP;
    const shellCompletes = runtime.signIn.relayOAuth?.returnedCode === 'complete';
    const cliUrl =
        forCli && !shellCompletes
            ? buildCliLoopbackUrl({
                  port: params.get('port'),
                  host: params.get('host'),
                  provider: params.get('provider'),
                  code,
                  nonce,
              })
            : null;
    const completesInPlace = !forCli && shellCompletes;

    useEffect(() => {
        if (ranRef.current) return;
        ranRef.current = true;
        if (!isComplete) return;

        if (forCli) {
            if (!cliUrl) return;
            setSentToCli(true);
            if (tabStore.get(HANDOFF_SENT_KEY) === nonce) return;
            tabStore.set(HANDOFF_SENT_KEY, nonce);
            window.location.replace(cliUrl);
            return;
        }
        if (completesInPlace) {
            void completeFromHandoff({ provider, code, nonce }).then(done => {
                if (done === 'link') navigate('/account', { replace: true });
            });
            return;
        }
        const url = buildOAuthDeeplink(provider, code, nonce, app);
        setDeeplink(url);
        if (tabStore.get(HANDOFF_SENT_KEY) === nonce) return;
        tabStore.set(HANDOFF_SENT_KEY, nonce);
        window.location.replace(url);
    }, [isComplete, provider, code, nonce, app, completeFromHandoff, navigate, completesInPlace, forCli, cliUrl]);

    if (forCli) {
        const cliFailed = !isComplete || !cliUrl;
        return (
            <AuthCard
                live
                title={cliFailed ? t('auth.social.failedTitle') : t('auth.social.handoffTitle')}
                subtitle={
                    cliFailed
                        ? t('auth.social.failedForCli')
                        : sentToCli
                          ? t('auth.social.handoffToCli')
                          : t('auth.social.signingIn')
                }
            >
                {cliFailed && shellCompletes ? (
                    <Button size="lg" onClick={() => navigate('/auth/welcome', { replace: true })}>
                        {t('auth.social.backToWelcome')}
                    </Button>
                ) : null}
            </AuthCard>
        );
    }

    const failed = !isComplete || isError;
    const inApp = completesInPlace;

    return (
        <AuthCard
            live
            title={failed ? t('auth.social.failedTitle') : t('auth.social.handoffTitle')}
            subtitle={
                failed
                    ? t(inApp ? 'auth.social.failed' : 'auth.social.failedInBrowser')
                    : deeplink
                      ? t('auth.social.handoffBody')
                      : t('auth.social.signingIn')
            }
        >
            <div className="flex flex-col gap-2">
                {failed ? (
                    inApp ? (
                        <Button size="lg" onClick={() => navigate('/auth/welcome', { replace: true })}>
                            {t('auth.social.backToWelcome')}
                        </Button>
                    ) : (
                        <Button size="lg" asChild>
                            <a href={buildAppDeeplink(app)}>{t('auth.social.openApp')}</a>
                        </Button>
                    )
                ) : (
                    deeplink && (
                        <>
                            <Button size="lg" asChild>
                                <a href={deeplink}>{t('auth.social.openApp')}</a>
                            </Button>
                            <p className="break-keep text-center text-caption text-muted-foreground">
                                {t('auth.social.closeTab')}
                            </p>
                        </>
                    )
                )}
            </div>
        </AuthCard>
    );
};

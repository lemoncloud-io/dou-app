import { useTranslation } from 'react-i18next';

import { FlaskConical } from 'lucide-react';

import { runtime } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { Switch } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';

import { openSubWebView, resolveSubWebViewAppUrl } from '../../../bridge';
import { haptics } from '../../../bridge/haptics';
import { useChatInputLockExperiment, usePlaceInviteExperiment, useRichComposerExperiment } from '../../../hooks';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { isDevBuild } from '../../../utils/buildEnv';
import { DebugUnlockDialog, debugOverlayActions, useDebugMode, useDebugUnlock } from '../../debug';
import { MiniAppCard } from '../components/MiniAppCard';
import { IN_APP_PAGES } from '../consts';

export const LabPage = () => {
    const { t } = useTranslation();
    const { isEnabled: isDebugMode } = useDebugMode();
    const placeInvite = usePlaceInviteExperiment();
    const chatInputLock = useChatInputLockExperiment();
    const richComposer = useRichComposerExperiment();
    const { toast } = useToast();
    const miniAppTab = runtime.settings.useConfigValue<boolean>('feature.miniApp.tab') === true;
    const miniAppPages = IN_APP_PAGES.filter(page => page.surface === 'miniApp');
    const debugPages = IN_APP_PAGES.filter(page => page.surface === 'debug');
    const { isChallengeOpen, hasError, registerTap, submitCode, cancelChallenge } = useDebugUnlock(
        runtime.settings.get<string>('debug.entryCode')
    );

    const openPage = async (appId: string) => {
        try {
            const url = await resolveSubWebViewAppUrl({ appId, query: '' }, isDevBuild() ? 'dev' : 'prod');
            if (!url) throw new Error(`No page for ${appId}`);
            await openSubWebView({ url, appId });
        } catch {
            toast({ title: t('mypage.lab.inAppOpenFailed'), variant: 'destructive' });
        }
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.lab.title')} />
            </div>

            <div className="flex flex-col gap-[18px] px-4 pb-8 pt-4">
                <div className="rounded-[18px] bg-primary/10 px-5 py-6">
                    <button
                        type="button"
                        aria-hidden="true"
                        tabIndex={-1}
                        onClick={registerTap}
                        className="mb-4 flex size-11 cursor-default items-center justify-center rounded-[14px] bg-primary/15 text-primary"
                    >
                        <FlaskConical className="size-6" aria-hidden="true" />
                    </button>
                    <h2 className="text-[18px] font-semibold tracking-[-0.36px] text-foreground">
                        {t('mypage.lab.heading')}
                    </h2>
                    <p className="mt-1 text-[14px] leading-[1.5] text-description">{t('mypage.lab.description')}</p>
                </div>

                <MenuCard title={t('mypage.lab.experiments')}>
                    <ListRow
                        title={t('mypage.lab.placeInvite')}
                        subtitle={t('mypage.lab.placeInviteSubtitle')}
                        trailing={
                            <Switch
                                checked={placeInvite.isEnabled}
                                onCheckedChange={on => {
                                    haptics.play('selection');
                                    placeInvite.setEnabled(on);
                                }}
                                label={t('mypage.lab.placeInvite')}
                            />
                        }
                    />
                    <ListRow
                        title={t('mypage.lab.chatInputLock')}
                        subtitle={t('mypage.lab.chatInputLockSubtitle')}
                        trailing={
                            <Switch
                                checked={chatInputLock.isEnabled}
                                onCheckedChange={on => {
                                    haptics.play('selection');
                                    chatInputLock.setEnabled(on);
                                }}
                                label={t('mypage.lab.chatInputLock')}
                            />
                        }
                    />
                    <ListRow
                        title={t('mypage.lab.richComposer')}
                        subtitle={t('mypage.lab.richComposerSubtitle')}
                        trailing={
                            <Switch
                                checked={richComposer.isEnabled}
                                onCheckedChange={on => {
                                    haptics.play('selection');
                                    richComposer.setEnabled(on);
                                }}
                                label={t('mypage.lab.richComposer')}
                            />
                        }
                    />
                </MenuCard>

                <MiniAppCard withLauncher={!miniAppTab}>
                    {miniAppPages.map(page => (
                        <ListRow
                            key={page.id}
                            title={t(page.titleKey)}
                            subtitle={t(page.subtitleKey)}
                            trailing={<IconChevronRight className="size-[18px] text-description" />}
                            onClick={() => void openPage(page.appId)}
                        />
                    ))}
                </MiniAppCard>

                {isDebugMode && (
                    <MenuCard title={t('mypage.lab.developerTools')}>
                        <ListRow
                            title={t('mypage.lab.openDebug')}
                            destructive
                            trailing={<IconChevronRight className="size-[18px] text-destructive" />}
                            onClick={() => debugOverlayActions.open('full')}
                        />
                    </MenuCard>
                )}

                {isDebugMode && debugPages.length > 0 && (
                    <div className="flex flex-col gap-2">
                        <MenuCard title={t('mypage.lab.inApp')}>
                            {debugPages.map(page => (
                                <ListRow
                                    key={page.id}
                                    title={t(page.titleKey)}
                                    subtitle={t(page.subtitleKey)}
                                    trailing={<IconChevronRight className="size-[18px] text-description" />}
                                    onClick={() => void openPage(page.appId)}
                                />
                            ))}
                        </MenuCard>
                        <p className="px-1 text-[13px] leading-[1.5] text-description">{t('mypage.lab.inAppNote')}</p>
                    </div>
                )}
            </div>

            <DebugUnlockDialog
                isOpen={isChallengeOpen}
                hasError={hasError}
                onSubmit={submitCode}
                onCancel={cancelChallenge}
            />
            <SafeAreaBottomSpacer />
        </div>
    );
};

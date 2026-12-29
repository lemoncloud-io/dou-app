import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { logger } from '@chatic/logger';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight, IconSpinner } from '@chatic/design-system-assets/icons';

import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { canRetryCloudSetup, cloudDisplayName, isCloudEnterable, resolveCloudRowState } from '../../../utils';
import { CloudIdentity } from '../components/CloudIdentity';
import { useOwnedCloud } from '../hooks/useOwnedCloud';
import { useRetryCloudSetup } from '../hooks/useRetryCloudSetup';

export const CloudHubPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { cloudId } = useParams<{ cloudId: string }>();
    const { toast } = useToast();
    const { cloud, isResolved } = useOwnedCloud(cloudId);
    const retrySetup = useRetryCloudSetup();

    useEffect(() => {
        if (isResolved && !cloud) navigate(ROUTES.mypage.cloud.manage, { replace: true });
    }, [isResolved, cloud, navigate]);

    const chevron = <IconChevronRight className="size-5 text-placeholder" />;
    const rowState = cloud ? resolveCloudRowState(cloud) : undefined;
    const canEnter = !!rowState && isCloudEnterable(rowState);
    const go = (to: string) => () => navigate(to);

    const retry = async () => {
        if (!cloud?.id) return;
        try {
            await retrySetup.mutateAsync({ id: cloud.id });
            toast({ title: t('mypage.cloudManage.hub.retrySuccess') });
        } catch (error) {
            logger.error('CLOUD', 'cloud setup retry failed', { error, data: { cloudId: cloud.id } });
            toast({ title: t('mypage.cloudManage.hub.retryFailed'), variant: 'destructive' });
        }
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.cloudManage.title')} />
            </div>
            {!cloud || !cloudId ? (
                <div role="status" aria-label={t('common.loading')} className="flex justify-center pt-20">
                    <IconSpinner className="size-6 animate-spin text-muted-foreground" />
                </div>
            ) : (
                <div className="flex flex-col gap-8 pb-8 pt-6">
                    <CloudIdentity name={cloudDisplayName(cloud)} />
                    <div className="px-4">
                        <MenuCard>
                            <ListRow
                                title={t('mypage.cloudManage.hub.profile')}
                                wrapSubtitle
                                subtitle={canEnter ? undefined : t('mypage.cloudManage.hub.notEnterable')}
                                trailing={chevron}
                                disabled={!canEnter}
                                onClick={go(ROUTES.mypage.cloud.edit(cloudId))}
                            />
                            <ListRow
                                title={t('mypage.cloudManage.hub.detail')}
                                trailing={chevron}
                                onClick={go(ROUTES.mypage.cloud.detail(cloudId))}
                            />
                            <ListRow
                                title={t('mypage.cloudManage.hub.places')}
                                wrapSubtitle
                                subtitle={canEnter ? undefined : t('mypage.cloudManage.hub.notEnterable')}
                                trailing={chevron}
                                disabled={!canEnter}
                                onClick={go(ROUTES.mypage.cloud.places(cloudId))}
                            />
                            <ListRow
                                title={t('mypage.cloudManage.hub.keys')}
                                wrapSubtitle
                                subtitle={canEnter ? undefined : t('mypage.cloudManage.hub.notEnterable')}
                                trailing={chevron}
                                disabled={!canEnter}
                                onClick={go(ROUTES.mypage.cloud.keys(cloudId))}
                            />
                            <ListRow
                                title={t('mypage.cloudManage.hub.usage')}
                                trailing={chevron}
                                onClick={go(ROUTES.mypage.cloud.usage(cloudId))}
                            />
                        </MenuCard>
                    </div>
                    {canRetryCloudSetup(cloud) && (
                        <div className="px-4">
                            <MenuCard>
                                <ListRow
                                    title={t('mypage.cloudManage.hub.retry')}
                                    disabled={retrySetup.isPending}
                                    onClick={() => void retry()}
                                />
                            </MenuCard>
                        </div>
                    )}
                </div>
            )}
            <SafeAreaBottomSpacer />
        </div>
    );
};

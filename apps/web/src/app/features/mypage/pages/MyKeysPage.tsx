import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-primitives/components/ui/button';
import { MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconSpinner } from '@chatic/design-system-assets/icons';

import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { SectionLabel } from '../components/SectionLabel';
import { useMyCloudGrants } from '../hooks/useCloudGrants';
import { GrantKeyItem } from '../components/GrantKeyItem';

export const MyKeysPage = () => {
    const { t } = useTranslation();
    const mine = useMyCloudGrants();

    const body = () => {
        if (mine.isLoading) {
            return (
                <div className="flex justify-center pt-20">
                    <IconSpinner className="size-6 animate-spin text-muted-foreground" />
                </div>
            );
        }
        if (mine.isError || !mine.data) {
            return (
                <div className="flex flex-col items-center gap-3 px-4 pt-16 text-center">
                    <p className="text-callout text-muted-foreground">{t('mypage.cloudManage.keys.failed')}</p>
                    <Button variant="outline" onClick={() => void mine.refetch()}>
                        {t('mypage.cloudManage.retry')}
                    </Button>
                </div>
            );
        }
        if (mine.data.groups.length === 0) {
            return (
                <div className="flex flex-col items-center gap-2 px-4 pt-16 text-center">
                    <p className="text-callout text-foreground">{t('mypage.myKeys.empty')}</p>
                    <p className="text-footnote leading-5 text-muted-foreground">
                        {t('mypage.myKeys.emptyDescription')}
                    </p>
                </div>
            );
        }
        return (
            <div className="flex flex-col gap-6 px-4">
                <p className="text-footnote leading-5 text-muted-foreground">{t('mypage.myKeys.intro')}</p>
                {mine.data.partial && (
                    <p className="text-footnote leading-5 text-muted-foreground">{t('mypage.myKeys.partial')}</p>
                )}
                {mine.data.groups.map(group => (
                    <section key={group.cloud.id} className="flex flex-col gap-2">
                        <SectionLabel title={group.cloud.name} />
                        <MenuCard className="px-0">
                            <div className="divide-y divide-border">
                                {[...group.grants]
                                    .sort((x, y) => Number(y.status === 'active') - Number(x.status === 'active'))
                                    .map(item => (
                                        <GrantKeyItem key={item.id} grant={item} />
                                    ))}
                            </div>
                        </MenuCard>
                    </section>
                ))}
                <p className="whitespace-pre-line rounded-lg bg-muted px-3 py-3 text-footnote leading-5 text-foreground">
                    {t('mypage.myKeys.howTo')}
                </p>
            </div>
        );
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.myKeys.entry')} />
            </div>
            <div className="pb-8 pt-6">{body()}</div>
            <SafeAreaBottomSpacer />
        </div>
    );
};

import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { IconChevronRight } from '@chatic/design-system-assets/icons';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { useOneScreenLoginEnabled } from '../../../hooks/useOneScreenLoginEnabled';
import { HELP_TOPICS } from '../topics';

export const HelpPage = (): JSX.Element => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const enabled = useOneScreenLoginEnabled();
    if (!enabled) return <Navigate to={ROUTES.home} replace />;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('help.title')} />
            </div>

            <div className="px-4 pb-8 pt-4">
                <MenuCard>
                    <div className="flex flex-col divide-y divide-input-border" data-testid="help-topics">
                        {HELP_TOPICS.map(topic => (
                            <ListRow
                                key={topic.slug}
                                data-testid={`help-topic-${topic.slug}`}
                                title={t(`help.topics.${topic.id}.title`)}
                                subtitle={t(`help.topics.${topic.id}.summary`)}
                                trailing={<IconChevronRight aria-hidden className="size-[18px] text-description" />}
                                onClick={() => navigate(ROUTES.help.topic(topic.slug))}
                            />
                        ))}
                    </div>
                </MenuCard>
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};

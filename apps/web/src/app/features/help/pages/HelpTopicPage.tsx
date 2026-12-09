import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';

import { IconChevronDown } from '@chatic/design-system-assets/icons';
import { cn } from '@chatic/design-system-primitives';
import { MenuCard } from '@chatic/design-system-patterns-mobile';

import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { useOneScreenLoginEnabled } from '../../../hooks/useOneScreenLoginEnabled';
import { helpTopicBySlug } from '../topics';

export const HelpTopicPage = (): JSX.Element => {
    const { t } = useTranslation();
    const { topic: slug } = useParams<{ topic: string }>();
    const enabled = useOneScreenLoginEnabled();
    const topic = helpTopicBySlug(slug);
    if (!enabled) return <Navigate to={ROUTES.home} replace />;
    if (!topic) return <Navigate to={ROUTES.help.root} replace />;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t(`help.topics.${topic.id}.title`)} />
            </div>

            <div className="flex flex-col gap-3 px-4 pt-4" data-testid={`help-cards-${topic.slug}`}>
                {topic.cards.map(card => {
                    const base = `help.topics.${topic.id}.cards.${card.key}`;
                    return (
                        <MenuCard key={card.key}>
                            <div className={cn('flex flex-col px-4 py-4', card.steps ? 'gap-2.5' : 'gap-1.5')}>
                                <div className="flex items-center gap-2">
                                    {card.dot && <span aria-hidden className={cn('size-2 rounded-full', card.dot)} />}
                                    <h2 className="text-[16px] font-semibold text-foreground">{t(`${base}.title`)}</h2>
                                </div>
                                {card.steps ? (
                                    <ol className="flex flex-col gap-2.5">
                                        {Array.from({ length: card.steps }, (_, index) => (
                                            <li key={index} className="flex items-start gap-2.5">
                                                <span
                                                    aria-hidden
                                                    className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-foreground"
                                                >
                                                    {index + 1}
                                                </span>
                                                <span className="break-keep text-[14px] leading-[21px] text-foreground">
                                                    {t(`${base}.steps.${index + 1}`)}
                                                </span>
                                            </li>
                                        ))}
                                    </ol>
                                ) : (
                                    <p className="break-keep text-[14px] leading-[21px] text-description">
                                        {t(`${base}.body`)}
                                    </p>
                                )}
                            </div>
                        </MenuCard>
                    );
                })}
            </div>

            <div className="flex flex-col gap-2 px-4 pb-8 pt-7">
                <h2 className="px-1 text-[14px] font-medium text-description">{t('help.faqTitle')}</h2>
                <MenuCard>
                    <div className="flex flex-col divide-y divide-input-border">
                        {topic.questions.map(question => (
                            <details key={question} className="group">
                                <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 text-[15px] text-foreground [&::-webkit-details-marker]:hidden">
                                    <span className="min-w-0 flex-1">{t(`help.faq.${question}.q`)}</span>
                                    <IconChevronDown
                                        aria-hidden
                                        className="size-[18px] shrink-0 text-description transition-transform group-open:rotate-180"
                                    />
                                </summary>
                                <p className="break-keep px-4 pb-4 text-[14px] leading-[21px] text-description">
                                    {t(`help.faq.${question}.a`)}
                                </p>
                            </details>
                        ))}
                    </div>
                </MenuCard>
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};

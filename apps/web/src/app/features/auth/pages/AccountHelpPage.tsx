import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { IconChevronDown } from '@chatic/design-system-assets/icons';
import { cn } from '@chatic/design-system-primitives';
import { MenuCard } from '@chatic/design-system-patterns-mobile';

import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { useOneScreenLoginEnabled } from '../hooks/useOneScreenLoginEnabled';

const CONCEPTS = [
    { key: 'account', dot: 'bg-chip-ink' },
    { key: 'cloud', dot: 'bg-primary' },
    { key: 'device', dot: 'bg-placeholder' },
] as const;

const QUESTIONS = ['newPhone', 'addSignIn', 'numberChanged'] as const;

export const AccountHelpPage = (): JSX.Element => {
    const { t } = useTranslation();
    const enabled = useOneScreenLoginEnabled();
    if (!enabled) return <Navigate to={ROUTES.home} replace />;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('accountHelp.title')} />
            </div>

            <div className="flex flex-col gap-3 px-4 pt-4" data-testid="account-help-concepts">
                {CONCEPTS.map(concept => (
                    <MenuCard key={concept.key}>
                        <div className="flex flex-col gap-1.5 px-4 py-4">
                            <div className="flex items-center gap-2">
                                <span aria-hidden className={cn('size-2 rounded-full', concept.dot)} />
                                <h2 className="text-[16px] font-semibold text-foreground">
                                    {t(`accountHelp.${concept.key}.title`)}
                                </h2>
                            </div>
                            <p className="break-keep text-[14px] leading-[21px] text-description">
                                {t(`accountHelp.${concept.key}.body`)}
                            </p>
                        </div>
                    </MenuCard>
                ))}
            </div>

            <div className="flex flex-col gap-2 px-4 pb-8 pt-7">
                <h2 className="px-1 text-[14px] font-medium text-description">{t('accountHelp.faqTitle')}</h2>
                <MenuCard>
                    <div className="flex flex-col divide-y divide-input-border">
                        {QUESTIONS.map(question => (
                            <details key={question} className="group">
                                <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 text-[15px] text-foreground [&::-webkit-details-marker]:hidden">
                                    <span className="min-w-0 flex-1">{t(`accountHelp.faq.${question}.q`)}</span>
                                    <IconChevronDown
                                        aria-hidden
                                        className="size-[18px] shrink-0 text-description transition-transform group-open:rotate-180"
                                    />
                                </summary>
                                <p className="break-keep px-4 pb-4 text-[14px] leading-[21px] text-description">
                                    {t(`accountHelp.faq.${question}.a`)}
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

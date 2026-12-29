import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router-dom';

import { IconChevronDown } from '@chatic/design-system-assets/icons';
import { FilterChip } from '@chatic/design-system-components-mobile';
import { cn } from '@chatic/design-system-primitives';
import { MenuCard } from '@chatic/design-system-patterns-mobile';

import { useOneScreenLoginEnabled } from '../../../hooks/useOneScreenLoginEnabled';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { HELP_SECTIONS, helpSectionBySlug } from '../topics';
import type { HelpSection } from '../topics';

const sectionElementId = (slug: string) => `help-${slug}`;

const scrollToSection = (slug: string, behavior: ScrollBehavior) => {
    const section = document.getElementById(sectionElementId(slug));
    const scroller = section?.closest<HTMLElement>('[data-help-scroller]');
    if (!section || !scroller) return;
    const sticky = scroller.querySelector('[data-help-sticky]')?.getBoundingClientRect().height ?? 0;
    const top =
        section.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - sticky;
    scroller.scrollTo({ top, behavior });
};

const HelpSectionBlock = ({ section }: { section: HelpSection }) => {
    const { t } = useTranslation();
    const prefix = `help.sections.${section.id}`;

    return (
        <section
            id={sectionElementId(section.slug)}
            aria-labelledby={`${sectionElementId(section.slug)}-title`}
            className="flex flex-col gap-3 px-4 pt-6"
            data-testid={`help-section-${section.slug}`}
        >
            <h2
                id={`${sectionElementId(section.slug)}-title`}
                className="px-1 text-heading font-bold leading-[26px] text-foreground"
            >
                {t(`${prefix}.title`)}
            </h2>

            {section.cards.map(card => {
                const base = `${prefix}.cards.${card.key}`;
                return (
                    <MenuCard key={card.key}>
                        <div className={cn('flex flex-col px-4 py-4', card.steps ? 'gap-2.5' : 'gap-1.5')}>
                            <div className="flex items-center gap-2">
                                {card.dot && <span aria-hidden className={cn('size-2 rounded-full', card.dot)} />}
                                <h3 className="text-body font-semibold text-foreground">{t(`${base}.title`)}</h3>
                            </div>
                            {card.steps ? (
                                <ol className="flex flex-col gap-2.5">
                                    {Array.from({ length: card.steps }, (_, index) => (
                                        <li key={index} className="flex items-start gap-2.5">
                                            <span
                                                aria-hidden
                                                className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-primary text-tiny font-bold text-foreground"
                                            >
                                                {index + 1}
                                            </span>
                                            <span className="break-keep text-footnote leading-[21px] text-foreground">
                                                {t(`${base}.steps.${index + 1}`)}
                                            </span>
                                        </li>
                                    ))}
                                </ol>
                            ) : (
                                <p className="break-keep text-footnote leading-[21px] text-muted-foreground">
                                    {t(`${base}.body`)}
                                </p>
                            )}
                        </div>
                    </MenuCard>
                );
            })}

            <h3 className="px-1 pt-2 text-footnote font-medium text-muted-foreground">{t('help.faqTitle')}</h3>
            <MenuCard>
                <div className="flex flex-col divide-y divide-border">
                    {section.questions.map(question => (
                        <details key={question} className="group">
                            <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 text-callout text-foreground [&::-webkit-details-marker]:hidden">
                                <span className="min-w-0 flex-1">{t(`help.faq.${question}.q`)}</span>
                                <IconChevronDown
                                    aria-hidden
                                    className="size-[18px] shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                                />
                            </summary>
                            <p className="break-keep px-4 pb-4 text-footnote leading-[21px] text-muted-foreground">
                                {t(`help.faq.${question}.a`)}
                            </p>
                        </details>
                    ))}
                </div>
            </MenuCard>
        </section>
    );
};

export const HelpPage = (): JSX.Element => {
    const { t } = useTranslation();
    const { hash } = useLocation();
    const enabled = useOneScreenLoginEnabled();
    const linked = helpSectionBySlug(hash.replace(/^#/, ''));
    const [selected, setSelected] = useState<string | undefined>(linked?.slug);

    const scrollToLinked = useCallback(
        (node: HTMLDivElement | null) => {
            if (node && linked) scrollToSection(linked.slug, 'auto');
        },
        [linked]
    );

    if (!enabled) return <Navigate to={ROUTES.home} replace />;

    return (
        <div
            ref={scrollToLinked}
            data-help-scroller
            className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background"
        >
            <div data-help-sticky className="sticky top-0 z-20 shrink-0 bg-background">
                <PageHeader title={t('help.title')} />
                <div
                    role="toolbar"
                    aria-label={t('help.sectionsLabel')}
                    className="flex gap-2 overflow-x-auto px-4 pb-3 pt-1 [scrollbar-width:none]"
                    data-testid="help-chips"
                >
                    {HELP_SECTIONS.map(section => (
                        <FilterChip
                            key={section.slug}
                            label={t(`help.sections.${section.id}.title`)}
                            selected={selected === section.slug}
                            onClick={() => {
                                setSelected(section.slug);
                                scrollToSection(section.slug, 'smooth');
                            }}
                        />
                    ))}
                </div>
            </div>

            {HELP_SECTIONS.map(section => (
                <HelpSectionBlock key={section.slug} section={section} />
            ))}
            <div className="pb-8" />
            <SafeAreaBottomSpacer />
        </div>
    );
};

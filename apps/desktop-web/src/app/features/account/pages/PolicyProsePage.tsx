import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-primitives';
import { runtime } from '@chatic/runtime-react';

import { PageShell } from '../../../shared';

const SectionBody = ({ section, level }: { section: runtime.data.PolicyTextSection; level: number }) => (
    <section>
        {level === 0 ? (
            <h2 className="mb-3 text-heading text-foreground">{section.title}</h2>
        ) : (
            <h3 className="mb-2 text-callout font-semibold text-foreground">{section.title}</h3>
        )}
        <div className="flex flex-col gap-2 text-callout leading-relaxed text-muted-foreground">
            {section.content.split('\n').map((para, i) => (
                <p key={i}>{para}</p>
            ))}
        </div>
        {section.subsections?.length ? (
            <div className="mt-4 flex flex-col gap-4 pl-4">
                {section.subsections.map((sub, i) => (
                    <SectionBody key={i} section={sub} level={level + 1} />
                ))}
            </div>
        ) : null}
    </section>
);

export const PolicyProsePage = ({
    backTo,
    backLabel,
    titleKey,
    document,
}: {
    backTo: string;
    backLabel?: string;
    titleKey: string;
    document: runtime.data.PolicyDocument;
}) => {
    const { t, i18n } = useTranslation();
    const { data, isPending, refetch, isFetching } = runtime.data.usePolicyEdition(
        document,
        i18n.language === 'ko' ? 'ko' : 'en'
    );

    return (
        <PageShell title={t(titleKey)} backTo={backTo} backLabel={backLabel ?? t('policy.list.title')}>
            {data ? (
                <>
                    <p className="mb-6 text-right text-caption text-muted-foreground">
                        {t('policy.effectiveDate')}: {data.effectiveDate}
                    </p>
                    <div className="flex flex-col gap-8 select-text">
                        {data.sections.map((section, index) => (
                            <SectionBody key={index} section={section} level={0} />
                        ))}
                    </div>
                </>
            ) : isPending ? (
                <p role="status" className="py-12 text-center text-callout text-muted-foreground">
                    {t('common.loading')}
                </p>
            ) : (
                <div role="alert" className="flex flex-col items-center gap-4 py-12 text-center">
                    <p className="text-callout text-muted-foreground">{t('policy.loadFailed')}</p>
                    <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
                        {t('policy.retry')}
                    </Button>
                </div>
            )}
        </PageShell>
    );
};

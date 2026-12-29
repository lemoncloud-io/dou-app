import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import { runtime } from '@chatic/runtime-react';

import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';

const SectionBody = ({ section, level }: { section: runtime.data.PolicyTextSection; level: number }) => (
    <div>
        {level === 0 ? (
            <h2 className="mb-3 text-heading leading-7 font-semibold text-foreground">{section.title}</h2>
        ) : (
            <h3 className="mb-2 text-body font-semibold text-foreground">{section.title}</h3>
        )}
        <div className="space-y-2 text-footnote leading-relaxed text-muted-foreground">
            {section.content.split('\n').map((para, i) => (
                <p key={i}>{para}</p>
            ))}
        </div>
        {section.subsections?.length ? (
            <div className="mt-4 space-y-4 pl-4">
                {section.subsections.map((sub, i) => (
                    <SectionBody key={i} section={sub} level={level + 1} />
                ))}
            </div>
        ) : null}
    </div>
);

export const PolicyEditionView = ({
    document,
    titleKey,
}: {
    document: runtime.data.PolicyDocument;
    titleKey: string;
}) => {
    const { t, i18n } = useTranslation();
    const { data, isPending, isFetching, refetch } = runtime.data.usePolicyEdition(
        document,
        i18n.language === 'ko' ? 'ko' : 'en'
    );

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader title={t(titleKey)} />

            <div className="flex-1 overflow-y-auto px-5 py-6">
                <div className="mx-auto max-w-reading">
                    {data ? (
                        <>
                            <p className="mb-6 text-right text-footnote leading-5 text-muted-foreground">
                                {t('mypage.policy.effectiveDate')}: {data.effectiveDate}
                            </p>
                            <div className="space-y-8">
                                {data.sections.map((section, index) => (
                                    <SectionBody key={index} section={section} level={0} />
                                ))}
                            </div>
                        </>
                    ) : isPending ? (
                        <p role="status" className="py-12 text-center text-footnote leading-5 text-muted-foreground">
                            {t('common.loading')}
                        </p>
                    ) : (
                        <div role="alert" className="flex flex-col items-center gap-4 py-12 text-center">
                            <p className="text-footnote leading-5 text-muted-foreground">
                                {t('mypage.policy.loadFailed')}
                            </p>
                            <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
                                {t('mypage.policy.retry')}
                            </Button>
                        </div>
                    )}
                </div>
                <SafeAreaBottomSpacer />
            </div>
        </div>
    );
};

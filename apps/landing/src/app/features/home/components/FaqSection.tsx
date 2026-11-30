import { type JSX } from 'react';
import { useTranslation } from 'react-i18next';

import { DOCS_URL } from '../../../config/links';

interface FaqItem {
    q: string;
    a: string;
}

export const FaqSection = (): JSX.Element => {
    const { t, i18n } = useTranslation();
    const items = t('faq.items', { returnObjects: true }) as FaqItem[];
    const docsHref = i18n.language === 'ko' ? `${DOCS_URL}/ko/docs` : `${DOCS_URL}/docs`;

    return (
        <section id="faq" aria-labelledby="faq-title" className="w-full bg-white">
            <div className="max-w-[960px] mx-auto px-6 md:px-10 py-16 md:py-24">
                <h2
                    id="faq-title"
                    className="font-heading font-bold text-navy text-center text-[28px] md:text-[44px] tracking-[-0.8px] leading-[1.1] mb-10 md:mb-14"
                >
                    {t('faq.title')}
                </h2>
                <dl className="flex flex-col gap-4">
                    {items.map(item => (
                        <div
                            key={item.q}
                            className="rounded-[28px] border border-subtitle/30 px-6 py-5 md:px-8 md:py-6"
                        >
                            <dt className="font-semibold text-navy text-lg md:text-xl mb-2">{item.q}</dt>
                            <dd className="text-desc-alt text-base md:text-lg leading-relaxed">{item.a}</dd>
                        </div>
                    ))}
                </dl>
                <p className="mt-10 text-center">
                    <a href={docsHref} className="underline text-navy hover:opacity-80 transition-opacity">
                        {t('faq.more')}
                    </a>
                </p>
            </div>
        </section>
    );
};

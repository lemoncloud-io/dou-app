import en from '../src/i18n/locales/en.json' with { type: 'json' };
import ko from '../src/i18n/locales/ko.json' with { type: 'json' };

export const ORIGIN = 'https://app.chatic.io';

const STORE_URLS = [
    'https://apps.apple.com/app/id6758658673',
    'https://play.google.com/store/apps/details?id=io.chatic.dou',
];

const ORGANIZATION_ID = 'https://chatic.io/#organization';

const organization = {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'LEMONCLOUD Co., Ltd.',
    url: 'https://lemoncloud.io',
};

const HOME = {
    en: { title: en.meta.title, description: en.meta.description },
    ko: { title: ko.meta.title, description: ko.meta.description },
};

const homeGraph = (lang, locale, url) => ({
    '@context': 'https://schema.org',
    '@graph': [
        {
            '@type': 'WebSite',
            '@id': `${ORIGIN}/#website`,
            url: `${ORIGIN}/`,
            name: 'DoU',
            alternateName: ko.meta.appName,
            inLanguage: ['en', 'ko'],
            publisher: organization,
        },
        {
            '@type': 'MobileApplication',
            '@id': `${ORIGIN}/#app`,
            name: 'DoU',
            alternateName: ko.meta.appName,
            url: `${ORIGIN}/`,
            description: locale.hero.subtitle,
            applicationCategory: 'CommunicationApplication',
            operatingSystem: 'iOS, Android',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', name: locale.pricing.basic.title },
            publisher: { '@id': ORGANIZATION_ID },
            sameAs: STORE_URLS,
        },
        {
            '@type': 'FAQPage',
            '@id': `${url}#faq`,
            inLanguage: lang,
            mainEntity: locale.faq.items.map(item => ({
                '@type': 'Question',
                name: item.q,
                acceptedAnswer: { '@type': 'Answer', text: item.a },
            })),
        },
    ],
});

const pageGraph = (lang, url, name) => ({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url,
    name,
    inLanguage: lang,
    isPartOf: { '@id': `${ORIGIN}/#website` },
    publisher: organization,
});

const homeAlternates = [
    { hreflang: 'en', href: `${ORIGIN}/` },
    { hreflang: 'ko', href: `${ORIGIN}/ko` },
    { hreflang: 'x-default', href: `${ORIGIN}/` },
];

const policy = (path, title, description) => ({
    path,
    lang: 'en',
    title,
    description,
    alternates: [],
    waitFor: 'h1',
    sources: ['libs/policy-content', 'apps/landing/src/app/features/policy'],
    jsonLd: pageGraph('en', `${ORIGIN}${path}`, title),
});

export const PAGES = [
    {
        path: '/',
        lang: 'en',
        ...HOME.en,
        alternates: homeAlternates,
        waitFor: '#faq dt',
        sources: ['apps/landing/src/app/features/home', 'apps/landing/src/i18n/locales/en.json'],
        jsonLd: homeGraph('en', en, `${ORIGIN}/`),
    },
    {
        path: '/ko',
        lang: 'ko',
        ...HOME.ko,
        alternates: homeAlternates,
        waitFor: '#faq dt',
        sources: ['apps/landing/src/app/features/home', 'apps/landing/src/i18n/locales/ko.json'],
        jsonLd: homeGraph('ko', ko, `${ORIGIN}/ko`),
    },
    policy(
        '/policy/terms',
        'DoU Terms of Service',
        "The terms between LEMONCLOUD and DoU users: forming the service agreement, joining and leaving, service changes and suspension, and each side's obligations."
    ),
    policy(
        '/policy/privacy',
        'DoU Privacy Policy',
        'What personal information DoU collects and why, how it is destroyed, how chat backups are managed, which crash tools are used, and who the privacy officer is.'
    ),
    policy(
        '/policy/child',
        'DoU Child Safety and Operating Standards',
        'DoU child safety standards: the ban on child sexual abuse and exploitation (CSAE), actions taken on violations, and how to report a problem.'
    ),
    {
        path: '/subscription/plans',
        lang: 'en',
        title: 'DoU plans and pricing',
        description:
            'Compare DoU cloud plans by the number of clouds they include and their monthly price. A first subscription starts with a 7-day free trial, then renews monthly.',
        alternates: [],
        waitFor: 'h1',
        sources: ['apps/landing/src/app/features/subscription'],
        jsonLd: pageGraph('en', `${ORIGIN}/subscription/plans`, 'DoU plans and pricing'),
    },
];

export const canonicalOf = page => (page.path === '/' ? `${ORIGIN}/` : `${ORIGIN}${page.path}`);

export const outputFileOf = page => (page.path === '/' ? 'index.html' : `${page.path.slice(1)}/index.html`);

export const robotsTxt = () =>
    [
        'User-agent: *',
        'Allow: /',
        'Disallow: /s/',
        'Disallow: /i?',
        'Disallow: /i/',
        'Disallow: /apps/',
        'Disallow: /subscription/',
        'Allow: /subscription/plans',
        '',
        `Sitemap: ${ORIGIN}/sitemap.xml`,
        '',
    ].join('\n');

const xmlEscape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const sitemapXml = (pages, lastmodOf) => {
    const urls = pages.map(page => {
        const lastmod = lastmodOf(page);
        const lines = [`    <loc>${xmlEscape(canonicalOf(page))}</loc>`];
        if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
        for (const alt of page.alternates) {
            lines.push(`    <xhtml:link rel="alternate" hreflang="${alt.hreflang}" href="${xmlEscape(alt.href)}" />`);
        }
        return `  <url>\n${lines.join('\n')}\n  </url>`;
    });
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
        ...urls,
        '</urlset>',
        '',
    ].join('\n');
};

import en from '../src/i18n/locales/en.json' with { type: 'json' };
import ko from '../src/i18n/locales/ko.json' with { type: 'json' };

import { devRobotsTxt } from '../../../scripts/noindex-dev-build.mjs';

import { ORIGIN, PAGES, canonicalOf, outputFileOf, robotsTxt, sitemapXml } from './pages.mjs';

const graphOf = page => page.jsonLd['@graph'] ?? [page.jsonLd];

describe('prerendered pages', () => {
    it.each(PAGES)('$path keeps its title within 60 and its description within 160 characters', page => {
        expect(page.title.length).toBeLessThanOrEqual(60);
        expect(page.description.length).toBeGreaterThan(50);
        expect(page.description.length).toBeLessThanOrEqual(160);
    });

    it('gives every page its own title and description', () => {
        expect(new Set(PAGES.map(page => page.title)).size).toBe(PAGES.length);
        expect(new Set(PAGES.map(page => page.description)).size).toBe(PAGES.length);
    });

    it('lists every hreflang alternate as a page that lists it back', () => {
        for (const page of PAGES) {
            for (const alt of page.alternates.filter(a => a.hreflang !== 'x-default')) {
                const target = PAGES.find(other => canonicalOf(other) === alt.href);
                expect(target?.lang).toBe(alt.hreflang);
                expect(target?.alternates.map(a => a.href)).toContain(canonicalOf(page));
            }
        }
    });

    it.each([
        ['/', en],
        ['/ko', ko],
    ])('%s answers in FAQPage data exactly what the visible FAQ says', (path, locale) => {
        const page = PAGES.find(p => p.path === path);
        const faq = graphOf(page).find(node => node['@type'] === 'FAQPage');
        expect(faq.mainEntity.map(q => [q.name, q.acceptedAnswer.text])).toEqual(locale.faq.items.map(i => [i.q, i.a]));
    });

    it('writes each page where S3 serves it without a trailing slash', () => {
        expect(PAGES.map(outputFileOf)).toContain('index.html');
        expect(PAGES.map(outputFileOf)).toContain('ko/index.html');
        expect(PAGES.map(canonicalOf).every(url => url === `${ORIGIN}/` || !url.endsWith('/'))).toBe(true);
    });
});

describe('crawler files', () => {
    it('points crawlers at the sitemap only on the published site', () => {
        expect(robotsTxt()).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
        expect(devRobotsTxt(ORIGIN)).not.toContain('Sitemap:');
    });

    it('keeps invite links and the account surface out of the index', () => {
        const robots = robotsTxt();
        expect(robots).toContain('Disallow: /s/');
        expect(robots).toContain('Disallow: /subscription/');
        expect(robots).toContain('Allow: /subscription/plans');
    });

    it('lists every page in the sitemap with its alternates', () => {
        const xml = sitemapXml(PAGES, () => '2026-11-30');
        for (const page of PAGES) expect(xml).toContain(`<loc>${canonicalOf(page)}</loc>`);
        expect(xml).toContain('hreflang="ko" href="https://app.chatic.io/ko"');
    });
});

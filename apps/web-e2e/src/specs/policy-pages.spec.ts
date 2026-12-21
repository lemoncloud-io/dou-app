import type { FakeBackend } from '../fixtures/backend';
import { currentPath } from '../support/app';
import { expect, test } from '../support/test';

const POLICY_DATA = 'https://app-dev.chatic.io/policy-data/v1';
const INDEX = `GET ${POLICY_DATA}/index.json`;

const edition = (title: string, effectiveDate: string, firstSection: string) => ({
    title,
    subtitle: title,
    currentVersion: 'v1',
    versions: [
        {
            version: 'v1',
            effectiveDate,
            sections: [
                { title: firstSection, content: 'The first paragraph.\nThe second paragraph.' },
                {
                    title: 'Article 2 (Markup)',
                    content: '<img src=x onerror="window.__policyXss=1">',
                    subsections: [{ title: 'Clause 2.1', content: 'A clause.' }],
                },
            ],
        },
    ],
});

const publishPolicies = (backend: FakeBackend): void => {
    backend.useHttp({
        [INDEX]: () => [
            { doc: 'terms', effective: '2026-04-02', langs: ['ko', 'en'], sha256: 'x' },
            { doc: 'terms', effective: '2025-03-05', langs: ['ko', 'en'], sha256: 'x' },
            { doc: 'terms', effective: '2999-01-01', langs: ['ko', 'en'], sha256: 'x' },
            { doc: 'privacy', effective: '2025-03-05', langs: ['ko'], sha256: 'x' },
        ],
        [`GET ${POLICY_DATA}/terms/2026-04-02.en.json`]: () =>
            edition('Terms of Service', 'April 2, 2026', 'Article 1 (Purpose)'),
        [`GET ${POLICY_DATA}/privacy/2025-03-05.ko.json`]: () =>
            edition('개인정보처리방침', '2025-03-05', '제1조 (목적)'),
    });
};

test.beforeEach(({ backend }) => publishPolicies(backend));

test('the terms show the edition in effective today, as text, from the published policy data', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    await page.goto('/');
    shell.push('OnNavigate', { path: '/mypage/policy/terms', replace: false });
    await expect.poll(() => currentPath(page)).toBe('/mypage/policy/terms');

    await expect(page.getByRole('heading', { name: 'Article 1 (Purpose)' })).toBeVisible();
    await expect(page.getByText('Effective Date: April 2, 2026')).toBeVisible();
    await expect(page.getByText('The second paragraph.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Clause 2.1' })).toBeVisible();
    await expect(page.getByText('<img src=x onerror="window.__policyXss=1">')).toBeVisible();
    expect(await page.evaluate(() => (window as { __policyXss?: number }).__policyXss)).toBeUndefined();
    expect(backend.unexpected.filter(key => key.includes('policy-data'))).toEqual([]);
    await evidence.shot('Terms from the published policy data');
});

test('a language the edition is not published in falls back to the Korean original', async ({ page, shell }) => {
    await page.goto('/');
    shell.push('OnNavigate', { path: '/mypage/policy/privacy', replace: false });

    await expect(page.getByRole('heading', { name: '제1조 (목적)' })).toBeVisible();
});

test('a policy read that fails offers a retry, and the retry shows the terms', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    backend.addHttpFault({ match: INDEX, status: 503, times: 2 });
    await page.goto('/');
    shell.push('OnNavigate', { path: '/mypage/policy/terms', replace: false });

    await expect(page.getByRole('alert')).toContainText("Couldn't load this page");
    await evidence.shot('Policy read failed');

    await page.getByRole('button', { name: 'Try again' }).click();

    await expect(page.getByRole('heading', { name: 'Article 1 (Purpose)' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
});

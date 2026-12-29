import type { Page } from '@playwright/test';

import { currentPath, goBack, myTab } from '../support/app';
import { expect, test } from '../support/test';

const iconRow = (page: Page) => page.getByRole('button', { name: /^App Icon/i });
const scrollPort = (page: Page) => page.getByTestId('settings-scroll-area');
const offset = (page: Page) => scrollPort(page).evaluate(el => el.scrollTop);

const openSettings = async (page: Page) => {
    await page.getByRole('button', { name: 'Open settings' }).click();
    await expect.poll(() => currentPath(page)).toBe('/mypage/settings');
    await expect(iconRow(page)).toBeVisible();
};

test('settings comes back where it was left, and starts at the top when entered again', async ({
    page,
    shell,
    shellPlatform,
    evidence,
}) => {
    shell.handle('FetchAppIcon', () => ({ iconName: 'DefaultIcon', supported: true }));
    shell.handle('FetchAppIconList', () => ({ availableIcons: [{ id: 'DefaultIcon', label: 'Default' }] }));
    await page.goto('/');
    await myTab(page).click();
    await openSettings(page);
    expect(await offset(page)).toBe(0);

    const max = await scrollPort(page).evaluate(el => el.scrollHeight - el.clientHeight);
    expect(max).toBeGreaterThan(0);

    for (const [row, path, left] of [
        [/^Lab/, '/mypage/settings/lab', Math.floor(max / 2)],
        [/^Send feedback/, '/mypage/feedback', max],
        [/^Terms & Policies/, '/mypage/policy', max],
    ] as const) {
        await scrollPort(page).evaluate((el, top) => el.scrollTo(0, top), left);
        await expect.poll(() => offset(page)).toBe(left);
        await evidence.shot(`Settings before ${path}`);
        await page.getByRole('button', { name: row }).click();
        await expect.poll(() => currentPath(page)).toBe(path);
        await goBack(page, shell, shellPlatform);
        await expect.poll(() => currentPath(page)).toBe('/mypage/settings');
        await expect(iconRow(page)).toBeAttached();
        expect(await offset(page)).toBe(left);
    }
    await evidence.shot('Settings after coming back');

    await goBack(page, shell, shellPlatform);
    await expect.poll(() => currentPath(page)).toBe('/mypage');
    await openSettings(page);
    expect(await offset(page)).toBe(0);
    await evidence.shot('Settings entered again');
});

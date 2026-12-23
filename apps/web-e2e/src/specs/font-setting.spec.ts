import type { Page } from '@playwright/test';

import { home } from '../support/app';
import { expect, test } from '../support/test';

const drawnFonts = (page: Page): Promise<string> =>
    page.evaluate(() => getComputedStyle(document.documentElement).fontFamily);

const countFontRequests = (page: Page): (() => number) => {
    let count = 0;
    page.on('request', request => {
        if (request.resourceType() === 'font') count += 1;
    });
    return () => count;
};

test('the app draws with its own font until the device font is chosen, and keeps the choice after a reload', async ({
    page,
    shell,
    evidence,
}) => {
    const fontRequests = countFontRequests(page);
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    expect(await drawnFonts(page)).toContain('DoU Pretendard');
    await expect.poll(fontRequests).toBeGreaterThan(0);

    shell.push('OnNavigate', { path: '/mypage/settings', replace: false });
    const fontRow = page.getByRole('button', { name: /^Font/ });
    await expect(fontRow).toContainText('DoU default');
    await evidence.shot('Settings, the font row');

    await fontRow.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Select Font').first()).toBeVisible();
    await evidence.shot('the font sheet');
    await sheet.getByRole('button', { name: 'Device font' }).click();

    await expect(fontRow).toContainText('Device font');
    expect(await drawnFonts(page)).not.toContain('Pretendard');
    await evidence.shot('Settings in the device font');

    const requestsBeforeReload = fontRequests();
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    expect(await drawnFonts(page)).not.toContain('Pretendard');
    expect(fontRequests()).toBe(requestsBeforeReload);
});

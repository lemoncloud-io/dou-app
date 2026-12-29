import type { Locator } from '@playwright/test';

import { installSubscriptions, PLAN, signedInMember, storeHandlers } from '../fixtures/subscription';
import { myTab } from '../support/app';
import { expect, test } from '../support/test';

const INSET = 34;

test('subscription details scroll under the bottom inset and still end above it', async ({
    page,
    shell,
    backend,
    shellPlatform,
    evidence,
}) => {
    signedInMember(backend);
    installSubscriptions(backend, shellPlatform).active = true;
    shell.use(storeHandlers(shellPlatform));
    await page.setViewportSize({ width: 390, height: 560 });

    await page.goto('/');
    await myTab(page).click();
    await page.getByRole('button', { name: 'Subscription', exact: true }).click();
    await page.getByRole('button', { name: `PRO ${PLAN.name} Active`, exact: true }).click();
    const lastNotice = page.getByRole('listitem').last();
    await expect(lastNotice).toBeAttached();
    await expect
        .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-page-transition')))
        .toBe(false);
    await page.evaluate(inset => document.documentElement.style.setProperty('--safe-bottom', `${inset}px`), INSET);

    const scrollArea = page.getByTestId('screen-layout-scroll-area');
    const spaceUnder = (target: Locator) =>
        target.evaluate(el => window.innerHeight - el.getBoundingClientRect().bottom);

    const max = await scrollArea.evaluate(el => el.scrollHeight - el.clientHeight);
    expect(max).toBeGreaterThan(INSET);
    await scrollArea.evaluate((el, top) => el.scrollTo(0, top), Math.floor(max / 2));
    await evidence.shot('Subscription details halfway down');
    expect(await spaceUnder(scrollArea)).toBe(0);

    await expect
        .poll(async () => {
            await scrollArea.evaluate(el => el.scrollTo(0, el.scrollHeight));
            return spaceUnder(lastNotice);
        })
        .toBeGreaterThanOrEqual(INSET);
    await evidence.shot('Subscription details scrolled to the end');
});

import type { Page } from '@playwright/test';

import { expect, test } from '../support/test';

const PROMO = /Create places in your own cloud|나만의 클라우드/;
const HALFWAY_MS = 40;

type CollapseLog = { started: Animation[]; hold: boolean };

const collapseLog = (page: Page) =>
    page.evaluate(() => (window as unknown as { __collapse: CollapseLog }).__collapse.started.length);

test('the cloud promo already on home stays still, and dismissing it collapses it away', async ({ page, evidence }) => {
    await page.addInitScript(
        ({ halfway }) => {
            const log: CollapseLog = { started: [], hold: false };
            (window as unknown as { __collapse: CollapseLog }).__collapse = log;
            const animate = Element.prototype.animate;
            Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
                const animation = animate.apply(this, args);
                if (this.hasAttribute('data-collapse-presence')) {
                    log.started.push(animation);
                    if (log.hold) {
                        animation.pause();
                        animation.currentTime = halfway;
                        animation.commitStyles();
                        animation.cancel();
                    }
                }
                return animation;
            };
        },
        { halfway: HALFWAY_MS }
    );

    await page.goto('/');
    const promo = page.getByText(PROMO);
    await expect(promo).toBeVisible();
    await page.waitForTimeout(500);
    expect(await collapseLog(page)).toBe(0);
    await evidence.shot('The promo is on home when it opens, with no slide-in');

    await page.evaluate(() => {
        (window as unknown as { __collapse: CollapseLog }).__collapse.hold = true;
    });
    await page.getByRole('button', { name: /^(Dismiss|닫기)$/ }).click();

    await expect.poll(() => collapseLog(page)).toBe(1);
    await expect(promo).toBeVisible();
    await evidence.shot('Dismissed, held halfway: the promo collapses and what is below slides up');
    await page.evaluate(() => {
        for (const animation of (window as unknown as { __collapse: CollapseLog }).__collapse.started) {
            ((animation.effect as KeyframeEffect).target as HTMLElement).removeAttribute('style');
            animation.finish();
        }
    });

    await expect(promo).toHaveCount(0);
    // eslint-disable-next-line no-restricted-syntax -- waits for the collapse wrapper, which has no role, to unmount
    await expect(page.locator('[data-collapse-presence]')).toHaveCount(0);
    await evidence.shot('The promo is gone once the collapse ends');
});

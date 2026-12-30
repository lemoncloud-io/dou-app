import type { Locator, Page } from '@playwright/test';

import { installSubscriptions, signedInMember, storeHandlers } from '../fixtures/subscription';
import { home } from '../support/app';
import type { Evidence } from '../support/evidence';
import { expect, test } from '../support/test';

const MIN_CONTRAST = 3;

const labelContrast = (button: Locator): Promise<number> =>
    button.evaluate(element => {
        const style = getComputedStyle(element);
        const luminance = (color: string): number => {
            const [r = 0, g = 0, b = 0, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
            if (alpha !== 1) throw new Error(`${color} is not opaque`);
            const [x = 0, y = 0, z = 0] = [r, g, b].map(value => {
                const c = value / 255;
                return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * x + 0.7152 * y + 0.0722 * z;
        };
        const [text, ground] = [luminance(style.color), luminance(style.backgroundColor)];
        return (Math.max(text, ground) + 0.05) / (Math.min(text, ground) + 0.05);
    });

const useMode = (page: Page, mode: 'light' | 'dark'): Promise<void> =>
    page.evaluate(next => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(next);
    }, mode);

const expectReadable = async (page: Page, button: Locator, evidence: Evidence): Promise<void> => {
    await expect(button).toBeDisabled();
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
    for (const mode of ['light', 'dark'] as const) {
        await useMode(page, mode);
        await expect
            .poll(() => labelContrast(button), { message: `${mode} label contrast` })
            .toBeGreaterThanOrEqual(MIN_CONTRAST);
        await evidence.shot(`${new URL(page.url()).pathname} with the button disabled, ${mode}`);
    }
};

test('the button of an empty plan picker can be read in light and dark', async ({
    page,
    shell,
    backend,
    shellPlatform,
    evidence,
}) => {
    signedInMember(backend);
    installSubscriptions(backend, shellPlatform);
    shell.use(storeHandlers(shellPlatform));
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await page.goto('/subscription/plans');
    await expectReadable(page, page.getByRole('button', { name: 'Continue', exact: true }), evidence);
});

test('the button of an empty login and sign-up form can be read in light and dark', async ({ page, evidence }) => {
    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await page.goto('/mypage/login/email');
    await expectReadable(page, page.getByTestId('login-email-submit'), evidence);
    await page.goto('/account/signup');
    await expectReadable(page, page.getByRole('button', { name: 'Verify Email', exact: true }), evidence);
});

import type { Page } from '@playwright/test';

import { guestProfile } from '../fixtures/guest';
import { signedInMember } from '../fixtures/subscription';
import { currentPath, myTab } from '../support/app';
import type { FakeBackend } from '../fixtures/backend';
import { expect, test } from '../support/test';

const signedInWithGoogleAndPhone = (backend: FakeBackend): void => {
    signedInMember(backend);
    backend.useSocket({
        'user.profile': () => {
            const profile = guestProfile(backend.deviceId);
            return {
                ...profile,
                roles: ['user'],
                $user: {
                    ...profile.$user,
                    name: 'Mina',
                    userRole: 'user',
                    link$: { social: { provider: 'google' }, phone: { hint: '1234' } },
                },
            };
        },
    });
};

const openMyPage = async (page: Page): Promise<void> => {
    await page.goto('/');
    await myTab(page).click();
    await expect(page.getByText('My account', { exact: true })).toBeVisible();
};

test.beforeEach(({ backend }) => signedInWithGoogleAndPhone(backend));

test('S12: signed in, My page groups the account, the clouds and the other devices', async ({ page, evidence }) => {
    await openMyPage(page);

    await expect(page.getByText('Link to an account', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Signed in with Google')).toBeVisible();
    await expect(page.getByText('Google · Phone number')).toBeVisible();
    await expect(page.getByText('Clouds', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /My clouds · Invited clouds/ })).toBeVisible();
    await expect(page.getByText('Other devices', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in on another device/ })).toBeVisible();
    await evidence.shot('My page, signed in');

    await page.getByRole('button', { name: /Sign-in methods/ }).click();
    await expect.poll(() => currentPath(page)).toBe('/mypage/account/sign-ins');
    await expect(page.getByText("Whichever of these you sign in with, it's the same account.")).toBeVisible();
    await expect(page.getByTestId('sign-in-row-phone')).toContainText('1234');
    await expect(page.getByTestId('sign-in-row-google')).toContainText('Linked');
    await evidence.shot('Sign-in methods');
});

test('S8: logout lists what stays and logs out on confirm', async ({ page, shell, backend, evidence }) => {
    await openMyPage(page);

    shell.push('OnNavigate', { path: '/mypage/settings', replace: false });
    await expect(page.getByTestId('settings-help')).toContainText('Help');
    await page.getByRole('button', { name: 'Logout', exact: true }).click();

    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText('Log out on this device?')).toBeVisible();
    await expect(dialog.getByText('Your chats and clouds are still there when you sign back in.')).toBeVisible();
    await evidence.shot('Logout dialog');

    await dialog.getByRole('button', { name: 'Logout', exact: true }).click();
    await expect.poll(() => backend.sent('auth.logout').length).toBeGreaterThan(0);
});

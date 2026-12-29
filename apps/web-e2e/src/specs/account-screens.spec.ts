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

test('an account whose profile carries no link state can still start linking from Sign-in methods', async ({
    page,
    backend,
    evidence,
}) => {
    let answerProfile: () => void = () => undefined;
    const profileHeld = new Promise<void>(resolve => (answerProfile = resolve));
    backend.useSocket({
        'user.profile': async () => {
            await profileHeld;
            const profile = guestProfile(backend.deviceId);
            const account$ = { id: 'E.e2e', stereo: 'email', name: 'mina@example.test' };
            return {
                ...profile,
                roles: ['user'],
                $user: { ...profile.$user, name: 'Mina', userRole: 'user', account$ },
            };
        },
    });
    await openMyPage(page);
    await page.getByRole('button', { name: /Sign-in methods/ }).click();
    await expect.poll(() => currentPath(page)).toBe('/mypage/account/sign-ins');
    await expect(page.getByRole('heading', { name: 'Sign-in methods' })).toBeVisible();
    await expect(page.getByTestId('sign-in-row-phone')).toHaveCount(0);

    answerProfile();
    await expect(page.getByTestId('sign-in-attach-google')).toBeVisible();
    await expect(page.getByTestId('sign-in-attach-phone')).toBeVisible();
    await expect(page.getByText('Not linked', { exact: true })).toHaveCount(0);
    await evidence.shot('Sign-in methods with no link state');

    await page.getByTestId('sign-in-attach-phone').click();
    await expect(page.getByRole('dialog', { name: 'Link a phone number to this account?' })).toBeVisible();
    await evidence.shot('Linking a phone starts from there');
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

test('the account photo is removed, and a failed save stays on the screen and says so', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const user = {
        ...guestProfile(backend.deviceId).$user,
        name: 'Mina',
        userRole: 'user',
        photo: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="orange"/></svg>')}`,
    };
    let refuse = true;
    backend.useSocket({
        'user.profile': () => ({ ...guestProfile(backend.deviceId), roles: ['user'], $user: user }),
        'user.update': data => {
            if (refuse) throw new Error('500 INTERNAL - refused by the scenario');
            return Object.assign(user, data);
        },
    });
    await openMyPage(page);
    // eslint-disable-next-line no-restricted-syntax -- the avatar image is decorative and has no role
    const photo = page.locator('img[src^="data:image/svg"]');
    await expect(photo.first()).toBeVisible();
    await evidence.shot('My page shows the account photo');

    shell.push('OnNavigate', { path: '/mypage/edit', replace: false });
    await page.getByRole('button', { name: 'Profile Photo', exact: true }).click();
    await page.getByRole('button', { name: 'Remove photo' }).click();
    const done = page.getByRole('button', { name: 'Done', exact: true });
    await done.click();
    await expect(page.getByText("Couldn't save your profile. Please try again.", { exact: true })).toBeVisible();
    expect(await currentPath(page)).toBe('/mypage/edit');
    await evidence.shot('a failed save stays and says so');

    refuse = false;
    await done.click();
    await expect.poll(() => currentPath(page)).toBe('/mypage');
    expect(backend.sent('user.update').at(-1)?.data).toMatchObject({ uploadId: '', photo: '' });
    await expect(photo).toHaveCount(0);
    await evidence.shot('My page is back on the default icon');
});

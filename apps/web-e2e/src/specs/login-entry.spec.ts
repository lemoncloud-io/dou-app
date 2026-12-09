import type { Page } from '@playwright/test';

import type { GoogleOAuthTokenResult } from '@chatic/bridge-messages';

import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../fixtures/cloud';
import { INVITED_PHONE, installCloudAccess } from '../fixtures/cloudAccess';
import { registerDeviceAnswer } from '../fixtures/guest';
import { currentPath, myTab, pressBack } from '../support/app';
import type { FakeBackend } from '../fixtures/backend';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const openSignIn = async (page: Page): Promise<void> => {
    await page.goto('/');
    await myTab(page).click();
    await page.getByText('Sign in required').click();
    await expect(page.getByRole('heading', { name: 'Sign in to DoU' })).toBeVisible();
};

const answerGoogle = (backend: FakeBackend) =>
    backend.useHttp({
        'POST /users/0/verify-native-token': () => {
            const answer = registerDeviceAnswer(backend.deviceId);
            return {
                ...answer,
                userRole: 'user',
                account$: { id: answer.accountId, stereo: 'google', name: 'guest@example.test' },
            };
        },
    });

const googleCredential = (platform: GoogleOAuthTokenResult['platform']): GoogleOAuthTokenResult => ({
    platform,
    provider: 'google',
    idToken: 'e2e-google-id-token',
    accessToken: 'e2e-google-access-token',
});

test('S1 S2: the phone sign-in asks about Google and Apple first, then continues with the number', async ({ page }) => {
    await openSignIn(page);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in with QR' })).toBeVisible();
    await expect(page.getByText("If it's your first time, a new account is made.", { exact: false })).toBeVisible();

    await page.getByRole('button', { name: 'Continue with phone number' }).click();
    const check = page.getByRole('dialog', { name: 'Have you used DoU with Google or Apple?' });
    await expect(check).toBeVisible();
    await expect(check.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByPlaceholder('Enter your phone number')).toHaveCount(0);

    await check.getByRole('button', { name: "It's my first time, continue with my number" }).click();
    await expect(page.getByPlaceholder('Enter your phone number')).toBeVisible();
});

test('S9: the login screen opens the account topic of help, and a question opens in place', async ({ page }) => {
    await openSignIn(page);
    await page.getByRole('button', { name: 'About accounts and clouds' }).click();

    await expect.poll(() => currentPath(page)).toBe('/help/account');
    await expect(page.getByRole('heading', { name: 'Accounts and clouds' })).toBeVisible();
    await expect(page.getByText('DoU account')).toBeVisible();
    await page.getByText('How do I carry on with a new phone?').click();
    await expect(page.getByText('Sign in on the new phone the way you did before.', { exact: false })).toBeVisible();
});

test('S9: help lists its topics and each opens its own page', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.history.pushState({}, '', '/help'));
    await page.goto('/help');
    await expect(page.getByRole('heading', { name: 'Help' })).toBeVisible();

    const topics = [
        ['Accounts and clouds', 'DoU account'],
        ['Ways to sign in', 'Link another method'],
        ['Sign in on another device', 'Signed-in devices'],
        ["Clouds you're invited to", "Clouds that can't be moved"],
    ] as const;
    for (const [title, card] of topics) {
        await page.getByRole('button', { name: title }).click();
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await expect(page.getByText(card, { exact: true })).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('heading', { name: 'Help' })).toBeVisible();
    }
});

const signInToMoveScreen = async (
    page: Page,
    shell: FakeShell,
    backend: FakeBackend,
    platform: GoogleOAuthTokenResult['platform']
) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);
    answerGoogle(backend);
    shell.handle('OAuthLogin', () => ({ result: googleCredential(platform) }));

    shell.push('OnNavigate', { path: cloudInvitePath('E2EPHONE'), replace: false });
    await page.goto('/');
    await page.getByRole('button', { name: 'Accept without signing in', exact: true }).click();
    await page.getByPlaceholder('Enter your phone number').fill(INVITED_PHONE);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByPlaceholder('Enter the code').fill('123456');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);

    shell.push('OnNavigate', { path: '/mypage/login', replace: false });
    await page.getByRole('button', { name: 'Continue with Google' }).click();

    const screen = page.getByRole('dialog', { name: 'Move the clouds you joined on this device to your account?' });
    await expect(screen).toBeVisible();
    return { access, screen };
};

test('S3: signing in after joining without sign-in offers to move the cloud, and moving calls link-guest', async ({
    page,
    shell,
    backend,
    shellPlatform,
}) => {
    const { access, screen } = await signInToMoveScreen(page, shell, backend, shellPlatform);
    await expect(screen.getByText('Signed in')).toBeVisible();
    await expect(screen.getByText(CLOUD.name)).toBeVisible();
    await screen.getByRole('button', { name: 'Move 1 cloud' }).click();

    await expect.poll(() => access.linkGuests).toEqual([CLOUD.id]);
    await expect(screen).toHaveCount(0);
});

test('S3: the Android back button closes the move screen without moving anything', async ({
    page,
    shell,
    backend,
    shellPlatform,
}) => {
    test.skip(shellPlatform !== 'android', 'the hardware back button is Android only');
    const { access, screen } = await signInToMoveScreen(page, shell, backend, shellPlatform);
    const pathBefore = await currentPath(page);

    pressBack(shell);

    await expect(screen).toHaveCount(0);
    expect(await currentPath(page)).toBe(pathBefore);
    expect(access.linkGuests).toEqual([]);
});

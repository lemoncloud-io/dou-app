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
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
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
    await expect(page.getByRole('button', { name: 'Sign in with another device' })).toBeVisible();
    await expect(page.getByText("If it's your first time, a new account is made.", { exact: false })).toBeVisible();

    await page.getByRole('button', { name: 'Continue with phone number' }).click();
    const check = page.getByRole('dialog', { name: 'Have you used DoU with Google or Apple?' });
    await expect(check).toBeVisible();
    await expect(check.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByPlaceholder('Enter your phone number')).toHaveCount(0);

    await check.getByRole('button', { name: "It's my first time, continue with my number" }).click();
    await expect(page.getByPlaceholder('Enter your phone number')).toBeVisible();
});

const HELP_SECTIONS = [
    {
        slug: 'account',
        title: 'Accounts and clouds',
        card: 'DoU account',
        questions: ['How do I carry on with a new phone?', 'What if the invited number has changed?'],
    },
    {
        slug: 'sign-in',
        title: 'Ways to sign in',
        card: 'Link another method',
        questions: ['Why does a phone number get a code?', 'My account is split in two', 'How do I unlink a method?'],
    },
    {
        slug: 'other-device',
        title: 'Sign in on another device',
        card: 'Connect with a QR or a code',
        questions: ["What if I don't have a phone?", "The QR won't scan"],
    },
    {
        slug: 'invited',
        title: "Clouds you're invited to",
        card: 'Link to account',
        questions: ["The invite link won't open"],
    },
] as const;

const helpSection = (page: Page, slug: string) => page.getByTestId(`help-section-${slug}`);

const sectionHeadingAtTop = async (page: Page, slug: string) =>
    helpSection(page, slug)
        .getByRole('heading', { level: 2 })
        .evaluate(heading => {
            const chips = document.querySelector('[data-testid="help-chips"]') as HTMLElement;
            const top = heading.getBoundingClientRect().top;
            const chipsBottom = chips.getBoundingClientRect().bottom;
            return chipsBottom > 0 && top >= chipsBottom - 1 && top < window.innerHeight / 2;
        });

test('S9: the login screen opens help at the top', async ({ page }) => {
    await openSignIn(page);
    await page.getByRole('button', { name: 'Help', exact: true }).click();

    await expect.poll(() => currentPath(page)).toBe('/help');
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
    await expect(helpSection(page, 'account').getByRole('heading', { level: 2 })).toBeInViewport();
});

test('S9: help is one page; every chip scrolls to its section and every question opens in place', async ({
    page,
    shell,
}) => {
    await page.goto('/');
    await expect(page.getByText('E2E Guest')).toBeVisible();
    shell.push('OnNavigate', { path: '/help', replace: false });
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
    const chips = page.getByTestId('help-chips').getByRole('button');
    await expect(chips).toHaveText(HELP_SECTIONS.map(section => section.title));

    for (const section of [...HELP_SECTIONS].reverse()) {
        await page.getByTestId('help-chips').getByRole('button', { name: section.title }).click();
        await expect.poll(() => sectionHeadingAtTop(page, section.slug)).toBe(true);
        await expect(helpSection(page, section.slug).getByText(section.card, { exact: true })).toBeVisible();
        for (const question of section.questions) {
            const row = helpSection(page, section.slug).getByText(question, { exact: true });
            await row.click();
            const questionGroup = helpSection(page, section.slug)
                .getByRole('group')
                .filter({ has: page.getByText(question, { exact: true }) });
            await expect(questionGroup).toHaveAttribute('open', '');
        }
    }
});

test('S9: an old per-topic help link opens help at that section', async ({ page, shell }) => {
    await page.goto('/');
    await expect(page.getByText('E2E Guest')).toBeVisible();
    for (const section of HELP_SECTIONS) {
        shell.push('OnNavigate', { path: `/help/${section.slug}`, replace: false });
        await expect
            .poll(() => page.evaluate(() => `${location.pathname}${location.hash}`))
            .toBe(`/help#${section.slug}`);
        await expect.poll(() => sectionHeadingAtTop(page, section.slug)).toBe(true);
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

    const screen = page.getByRole('dialog', { name: 'Link the clouds you joined on this device to your account?' });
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
    await screen.getByRole('button', { name: 'Link 1 cloud' }).click();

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

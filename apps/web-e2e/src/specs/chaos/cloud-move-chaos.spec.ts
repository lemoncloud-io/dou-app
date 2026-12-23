import type { Page } from '@playwright/test';

import { registerDeviceAnswer } from '../../fixtures/guest';
import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../../fixtures/cloud';
import { INVITED_PHONE, installCloudAccess, seedDeviceCloud, type CloudAccessState } from '../../fixtures/cloudAccess';
import type { FakeBackend } from '../../fixtures/backend';
import { signedInMember } from '../../fixtures/subscription';
import { currentPath } from '../../support/app';
import type { FakeShell, ShellPlatform } from '../../support/fake-shell/fakeShell';
import { expect, test } from '../../support/test';

const SECOND = { id: '1000098', name: 'E2E Second Cloud' } as const;
const THIRD = { id: '1000097', name: 'E2E Third Cloud' } as const;

const card = (page: Page) => page.getByTestId('home-cloud-move-card');
const screen = (page: Page) => page.getByTestId('cloud-move-sign-in');
const saveSheet = (page: Page) => page.getByRole('dialog').filter({ has: page.getByTestId('link-clouds-list') });
const row = (page: Page, name: string) => saveSheet(page).getByRole('listitem').filter({ hasText: name });
const count = (ids: readonly string[], id: string) => ids.filter(entry => entry === id).length;

const googleAnswers = (shell: FakeShell, backend: FakeBackend, platform: ShellPlatform) => {
    shell.handle('OAuthLogin', () => ({
        result: {
            platform,
            provider: 'google',
            idToken: 'e2e-google-id-token',
            accessToken: 'e2e-google-access-token',
        },
    }));
    backend.useHttp({
        'POST /users/0/verify-native-token': () => {
            signedInMember(backend);
            const reply = registerDeviceAnswer(backend.deviceId);
            return { ...reply, userRole: 'user', account$: { id: reply.accountId, stereo: 'google', name: 'e2e' } };
        },
    });
};

const reachMoveScreen = async (
    page: Page,
    shell: FakeShell,
    access: CloudAccessState,
    seed: readonly { id: string; name: string }[] = []
) => {
    shell.push('OnNavigate', { path: cloudInvitePath('E2ECHAOSMOVE'), replace: false });
    await page.goto('/');
    await page.getByRole('button', { name: 'Accept without signing in', exact: true }).click();
    await page.getByPlaceholder('Enter your phone number').fill(INVITED_PHONE);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByPlaceholder('Enter the code').fill('123456');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);
    for (const cloud of seed) seedDeviceCloud(shell, access, cloud);
    if (seed.length > 0) await page.reload();
    shell.push('OnNavigate', { path: '/', replace: false });
    await card(page).getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(screen(page).getByText(CLOUD.name, { exact: true })).toBeVisible();
};

test(
    'a link held by a slow server across a relay socket drop links the cloud once and leaves no spinner',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, evidence, shellPlatform }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        googleAnswers(shell, backend, shellPlatform);
        let release: () => void = () => undefined;
        access.holdLink = new Promise<void>(resolve => (release = resolve));

        await reachMoveScreen(page, shell, access);
        await screen(page).getByRole('button', { name: 'Sign in with Google' }).click();
        await expect.poll(() => access.linkGuests).toEqual([CLOUD.id]);
        await expect.poll(() => currentPath(page)).toBe('/');
        await chaos.dropSocket({ downFor: 1500 });
        await evidence.shot('link held while the relay socket is down');

        release();
        await expect(page.getByText('Linked to your account', { exact: true })).toBeVisible();
        await expect(card(page)).toHaveCount(0);
        // eslint-disable-next-line no-restricted-syntax -- waits until nothing on the page is busy, whatever its role
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        expect(access.linkGuests).toEqual([CLOUD.id]);
        chaos.recovered('linked once after the held reply and the reconnect');
    }
);

test(
    'the save screen held by a slow server takes no second run from extra taps',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, shellPlatform }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        googleAnswers(shell, backend, shellPlatform);

        await reachMoveScreen(page, shell, access, [SECOND, THIRD]);
        await screen(page).getByRole('button', { name: 'Sign in with Google' }).click();
        await expect(page.getByText('Linked to your account', { exact: true })).toBeVisible();
        const lift = chaos.latency(2500, { http: [/\/users\/0\/link-guest/] });
        await saveSheet(page).getByRole('button', { name: 'Link 2 clouds', exact: true }).click();
        const save = saveSheet(page).getByRole('button').first();
        await expect(save).toBeDisabled();
        await save.click({ force: true });
        await save.click({ force: true });

        await expect(saveSheet(page)).toHaveCount(0, { timeout: 15_000 });
        lift();
        expect(count(access.linkGuests, SECOND.id)).toBe(1);
        expect(count(access.linkGuests, THIRD.id)).toBe(1);
        expect(count(access.linkGuests, CLOUD.id)).toBe(1);
        chaos.recovered('each cloud linked once');
    }
);

test(
    'going offline before the save leaves every row to retry, and the retry after reconnecting links each once',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, shellPlatform }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        googleAnswers(shell, backend, shellPlatform);

        await reachMoveScreen(page, shell, access, [SECOND, THIRD]);
        await screen(page).getByRole('button', { name: 'Sign in with Google' }).click();
        await expect(page.getByText('Linked to your account', { exact: true })).toBeVisible();
        await expect(saveSheet(page)).toBeVisible();

        await chaos.offline();
        await saveSheet(page).getByRole('button', { name: 'Link 2 clouds', exact: true }).click();
        await expect(row(page, SECOND.name)).toContainText('Connection lost');
        await expect(row(page, THIRD.name)).toContainText('Connection lost');
        const retry = saveSheet(page).getByRole('button', { name: 'Retry 2 clouds', exact: true });
        await expect(retry).toBeEnabled();

        await chaos.online();
        await retry.click();
        await expect(saveSheet(page)).toHaveCount(0);
        expect(count(access.linkGuests, SECOND.id)).toBe(1);
        expect(count(access.linkGuests, THIRD.id)).toBe(1);
        chaos.recovered('the retry after reconnecting linked both');
    }
);

test(
    'a 503 then a slow retry on one row links it once and leaves the linked row alone',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, shellPlatform }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        googleAnswers(shell, backend, shellPlatform);

        await reachMoveScreen(page, shell, access, [SECOND, THIRD]);
        await screen(page).getByRole('button', { name: 'Sign in with Google' }).click();
        await expect(saveSheet(page)).toBeVisible();
        chaos.failHttp(new RegExp(`/users/0/link-guest`), { status: 503, times: 1 });
        await saveSheet(page).getByRole('button', { name: 'Link 2 clouds', exact: true }).click();
        await expect(saveSheet(page).getByRole('button', { name: 'Retry 1 cloud', exact: true })).toBeVisible();
        const failed = (await row(page, SECOND.name).textContent())?.includes('Connection lost') ? SECOND : THIRD;

        const lift = chaos.latency(2000, { http: [/\/users\/0\/link-guest/] });
        await saveSheet(page).getByRole('button', { name: 'Retry 1 cloud', exact: true }).click();
        await expect(saveSheet(page)).toHaveCount(0, { timeout: 15_000 });
        lift();
        const other = failed === SECOND ? THIRD : SECOND;
        expect(count(access.linkGuests, other.id)).toBe(1);
        expect(count(access.linkGuests, failed.id)).toBe(1);
        chaos.recovered('the failed row linked on the retry');
    }
);

import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../../fixtures/cloud';
import { ACCEPT_TOKEN, INVITED_PHONE, installCloudAccess } from '../../fixtures/cloudAccess';
import { currentPath } from '../../support/app';
import type { FakeShell } from '../../support/fake-shell/fakeShell';
import { expect, test } from '../../support/test';

const ROOM_PATH = `/channels/${CLOUD_ROOM.id}/room`;

const phoneStep = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Accept invite · 2 / 3' });
const confirmButton = (page: Page) => phoneStep(page).getByRole('button', { name: 'Confirm', exact: true });
const footerButton = (page: Page) => phoneStep(page).getByRole('button').last();
const dialog = (page: Page) => page.getByRole('alertdialog');

const reachCode = async (page: Page, shell: FakeShell) => {
    shell.push('OnNavigate', { path: cloudInvitePath('E2ECHAOS'), replace: false });
    await page.goto('/');
    await page.getByRole('button', { name: 'Accept without signing in', exact: true }).click();
    await page.getByPlaceholder('Enter your phone number').fill(INVITED_PHONE);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByPlaceholder('Enter the code').fill('123456');
};

test(
    'an accept held by a slow server shows one busy button, ignores more taps, and enters once',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, evidence }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        let release: () => void = () => undefined;
        access.holdAccept = new Promise<void>(resolve => (release = resolve));

        await reachCode(page, shell);
        await confirmButton(page).click();
        await expect.poll(() => access.invitesAccepted.length).toBe(1);
        await expect(footerButton(page)).toBeDisabled();
        await footerButton(page).click({ force: true });
        await footerButton(page).click({ force: true });
        await evidence.shot('accept held: the confirm button is busy');

        release();
        await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
        expect(access.tokensIssued).toHaveLength(1);
        expect(access.invitesAccepted).toHaveLength(1);
        chaos.recovered('entered once after the held accept answered');
    }
);

test(
    'the relay socket dropping while the accept is in flight does not repeat the accept',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        let release: () => void = () => undefined;
        access.holdAccept = new Promise<void>(resolve => (release = resolve));

        await reachCode(page, shell);
        await confirmButton(page).click();
        await expect.poll(() => access.invitesAccepted.length).toBe(1);
        await chaos.dropSocket({ downFor: 2_000 });
        release();

        await expect.poll(() => currentPath(page), { timeout: 15_000 }).toBe(ROOM_PATH);
        await expect
            .poll(() => backend.sent('auth.update').filter(frame => frame.connection > 1).length, { timeout: 15_000 })
            .toBeGreaterThan(0);
        expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
        chaos.recovered('relay socket back, one accept');
    }
);

test(
    'a 503 on the accept, then Try again while the server is still slow, sends the accept exactly twice and enters',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        access.acceptReplies.push({ status: 503, body: '503 SERVICE UNAVAILABLE - busy' });

        await reachCode(page, shell);
        await confirmButton(page).click();
        await expect(dialog(page).getByText("We couldn't finish accepting")).toBeVisible();

        let release: () => void = () => undefined;
        access.holdAccept = new Promise<void>(resolve => (release = resolve));
        await dialog(page).getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(dialog(page)).toHaveCount(0);
        await expect.poll(() => access.invitesAccepted.length).toBe(2);
        release();

        await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
        expect(access.tokensIssued).toHaveLength(1);
        expect(access.invitesAccepted).toHaveLength(2);
        chaos.recovered('second accept entered with the same token');
    }
);

test(
    'going offline before the code is confirmed says the check failed, and Try again online enters once',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);

        await reachCode(page, shell);
        await chaos.offline();
        await confirmButton(page).click();
        await expect(dialog(page).getByText("We couldn't verify you")).toBeVisible();
        expect(access.invitesAccepted).toEqual([]);

        await chaos.online();
        await dialog(page).getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(confirmButton(page)).toBeEnabled();
        await confirmButton(page).click();

        await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
        expect(access.invitesAccepted).toHaveLength(1);
        chaos.recovered('entered once after the network returned');
    }
);

test(
    'going offline while the accept answers holds the spinner, and coming back online finishes the entry once',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos, evidence }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        let release: () => void = () => undefined;
        access.holdAccept = new Promise<void>(resolve => (release = resolve));

        await reachCode(page, shell);
        await confirmButton(page).click();
        await expect.poll(() => access.invitesAccepted.length).toBe(1);
        await chaos.offline();
        release();
        await page.waitForTimeout(3_000);
        await evidence.shot('offline after the accept answered');

        await chaos.online();
        await expect.poll(() => currentPath(page), { timeout: 20_000 }).toBe(ROOM_PATH);
        expect(access.tokensIssued).toHaveLength(1);
        expect(access.invitesAccepted).toHaveLength(1);
        await expect(phoneStep(page)).toHaveCount(0);
        chaos.recovered('entry finished once the network returned');
    }
);

test(
    'an accept lost to the network offers Try again, which reuses the token and enters once',
    { tag: '@chaos' },
    async ({ page, shell, backend, chaos }) => {
        installCloud(backend, { profileInPlace: true });
        const access = installCloudAccess(backend);
        chaos.failHttp(`POST ${CLOUD.backend}/oauth/login-invite`, { hang: true, hangMs: 1_500, times: 1 });

        await reachCode(page, shell);
        await confirmButton(page).click();

        await expect(dialog(page)).toBeVisible({ timeout: 15_000 });
        await expect(dialog(page).getByText("We couldn't finish accepting")).toBeVisible();
        await dialog(page).getByRole('button', { name: 'Try again', exact: true }).click();

        await expect.poll(() => currentPath(page)).toBe(ROOM_PATH);
        expect(access.tokensIssued).toHaveLength(1);
        expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
        chaos.recovered('entered on retry with the same token');
    }
);

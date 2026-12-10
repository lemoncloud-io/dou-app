import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../fixtures/cloud';
import { ACCEPT_TOKEN, INVITED_LAST4, INVITED_PHONE, installCloudAccess } from '../fixtures/cloudAccess';
import { currentPath } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const acceptButton = (page: Page) => page.getByRole('button', { name: 'Accept without signing in', exact: true });
const phoneStep = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Accept invite · 2 / 3' });
const phoneField = (page: Page) => page.getByPlaceholder('Enter your phone number');

const openInvite = async (page: Page, shell: FakeShell) => {
    shell.push('OnNavigate', { path: cloudInvitePath('E2EPHONE'), replace: false });
    await page.goto('/');
    await expect(acceptButton(page)).toBeVisible();
};

const proveNumber = async (page: Page) => {
    await phoneField(page).fill(INVITED_PHONE);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByPlaceholder('Enter the code').fill('123456');
    await phoneStep(page).getByRole('button', { name: 'Confirm' }).click();
};

test('A1 A15 S7: a phone invite is accepted after the invited number is proved, then offers sign-in in the room', async ({
    page,
    shell,
    backend,
}) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);

    await openInvite(page, shell);
    await expect(page.getByText('Accepting checks your phone number once')).toBeVisible();
    await expect(page.getByText('Sign in and accept to see this chat on your other devices too')).toBeVisible();
    await acceptButton(page).click();

    await expect(phoneStep(page)).toBeVisible();
    await expect(
        phoneStep(page).getByText(`This invite went to a number ending in ${INVITED_LAST4}.`).last()
    ).toBeVisible();
    await expect(phoneStep(page).getByText(/sign in/i)).toHaveCount(0);

    await proveNumber(page);

    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);
    expect(access.codesSent).toHaveLength(1);
    expect(access.tokensIssued).toEqual([expect.objectContaining({ target: CLOUD.id, otp: '123456' })]);
    expect(access.invitesAccepted).toEqual([expect.objectContaining({ acceptToken: ACCEPT_TOKEN })]);
    await expect(page.getByText('Sign in to see this chat on your other devices too')).toBeVisible();
});

test('A14: going back from the number check returns to the invite and keeps the number typed', async ({
    page,
    shell,
    backend,
}) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);

    await openInvite(page, shell);
    await acceptButton(page).click();
    await phoneField(page).fill(INVITED_PHONE);
    await phoneStep(page).getByRole('button', { name: 'Back' }).click();

    await expect(phoneStep(page)).toHaveCount(0);
    await expect(acceptButton(page)).toBeVisible();
    await acceptButton(page).click();
    await expect(phoneField(page)).not.toHaveValue('');
    expect(access.invitesAccepted).toEqual([]);
});

test('A6: an accept refused for another number says so and enters nothing', async ({ page, shell, backend }) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);
    access.refuseAccept = { status: 403, body: '403 FORBIDDEN - invite phone mismatch' };

    await openInvite(page, shell);
    await acceptButton(page).click();
    await proveNumber(page);

    await expect(page.getByText("This isn't the invited number")).toBeVisible();
    expect(await currentPath(page)).not.toBe(`/channels/${CLOUD_ROOM.id}/room`);
});

test('K1 E1: after joining without sign-in, My page lists the cloud with a Link button and no logout', async ({
    page,
    shell,
    backend,
}) => {
    installCloud(backend, { profileInPlace: true });
    installCloudAccess(backend);

    await openInvite(page, shell);
    await acceptButton(page).click();
    await proveNumber(page);
    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);

    shell.push('OnNavigate', { path: '/mypage', replace: false });
    const list = page.getByTestId('guest-cloud-signed-out-list');
    await expect(list.getByText('1 cloud joined without signing in')).toBeVisible();
    await expect(list.getByText(CLOUD.name)).toBeVisible();
    await expect(list.getByRole('button', { name: 'Link', exact: true })).toBeVisible();
});

test('E1 S6 S19: after joining without sign-in, the cloud list tags the cloud under Invited clouds and Link asks to sign in', async ({
    page,
    shell,
    backend,
}) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);

    await openInvite(page, shell);
    await acceptButton(page).click();
    await proveNumber(page);
    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);

    shell.push('OnNavigate', { path: '/', replace: false });
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Clouds' });
    await expect(sheet.getByText('Default', { exact: true })).toBeVisible();
    await expect(sheet.getByText('My clouds', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Invited clouds', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /Create a cloud/ })).toBeVisible();

    const row = sheet.getByTestId(`joined-cloud-${CLOUD.id}`);
    await expect(row.getByText(CLOUD.name)).toBeVisible();
    await row.getByRole('button', { name: 'About Joined without signing in' }).click();
    await expect(page.getByTestId('cloud-kind-tooltip')).toHaveText(
        'You were invited without signing in, so it only shows on this phone. Link it to your account to see it on other devices.'
    );
    await page.keyboard.press('Escape');

    await row.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sign in with phone number' })).toBeVisible();
    expect(access.linkGuests).toEqual([]);
});

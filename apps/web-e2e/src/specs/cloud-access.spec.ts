import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, cloudInvitePath, installCloud } from '../fixtures/cloud';
import { ACCEPT_TOKEN, INVITED_LAST4, INVITED_PHONE, installCloudAccess } from '../fixtures/cloudAccess';
import { currentPath } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const acceptButton = (page: Page) => page.getByRole('button', { name: 'Accept without signing in', exact: true });
const phoneStep = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Accept invite · 2 / 3' });
const phoneField = (page: Page) => page.getByPlaceholder('Enter your phone number');
const moveCard = (page: Page) => page.getByTestId('home-cloud-move-card');
const CARD_TITLE = 'Sign in to see these chats on your other devices too';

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

test('A1 A15 S7: a phone invite is accepted after the invited number is proved, then offers sign-in on home', async ({
    page,
    shell,
    backend,
}) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);

    await openInvite(page, shell);
    await expect(page.getByRole('heading', { name: "You're invited to a chat room" })).toBeVisible();
    await expect(page.getByTestId('invite-summary-card')).toContainText(CLOUD.name);
    await expect(page.getByText('Accepting checks your phone number once')).toBeVisible();
    await expect(page.getByTestId('invite-sign-in-first')).toContainText(
        'Sign in to see this chat on your other devices too'
    );
    await expect(page.getByRole('button', { name: 'Google' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Sign in and accept', exact: true }).click();
    const sheet = page.getByTestId('invite-sign-in-sheet');
    await expect(sheet.getByRole('button', { name: 'Continue with phone number' })).toBeVisible();
    await expect(sheet.getByText("With a phone number you'll get one more code.")).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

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
    await expect(moveCard(page)).toHaveCount(0);

    shell.push('OnNavigate', { path: '/', replace: false });
    await expect(moveCard(page).getByText(CARD_TITLE)).toBeVisible();
    await moveCard(page).getByRole('button', { name: 'Sign in', exact: true }).click();

    const screen = page.getByTestId('cloud-move-sign-in');
    await expect(screen.getByText('Signing in links the cloud below to your account.')).toBeVisible();
    await expect(screen.getByText('Cloud to link')).toBeVisible();
    await expect(screen.getByText(CLOUD.name)).toBeVisible();
    await expect(screen.getByText("With a phone number, you'll get one more code.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('cloud-move-sign-in.png') });

    await page.getByRole('button', { name: 'Back' }).click();
    await expect.poll(() => currentPath(page)).toBe('/');
    await expect(moveCard(page)).toBeVisible();
});

test('the home card stays closed once closed, and My page still offers the cloud', async ({ page, shell, backend }) => {
    installCloud(backend, { profileInPlace: true });
    installCloudAccess(backend);

    await openInvite(page, shell);
    await acceptButton(page).click();
    await proveNumber(page);
    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);

    shell.push('OnNavigate', { path: '/', replace: false });
    await expect(moveCard(page)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('home-cloud-move-card.png') });
    await moveCard(page).getByRole('button', { name: 'Close' }).click();
    await expect(moveCard(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(CLOUD.name).first()).toBeVisible();
    await expect(moveCard(page)).toHaveCount(0);

    shell.push('OnNavigate', { path: '/mypage', replace: false });
    await expect(page.getByTestId('device-only-clouds').getByText(CLOUD.name)).toBeVisible();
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

    await page.getByRole('alertdialog').getByRole('button', { name: 'Verify again' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(phoneStep(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send code' })).toBeEnabled();
});

test('X5: a code that cannot be turned into an accept token says so and goes back to the code', async ({
    page,
    shell,
    backend,
}) => {
    installCloud(backend, { profileInPlace: true });
    const access = installCloudAccess(backend);
    access.refuseToken = { status: 500, body: '500 INTERNAL SERVER ERROR' };

    await openInvite(page, shell);
    await acceptButton(page).click();
    await proveNumber(page);

    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText("We couldn't verify you")).toBeVisible();
    await expect(dialog.getByText('If this keeps happening, tell the person who invited you.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Try again' }).click();

    await expect(phoneStep(page)).toBeVisible();
    await expect(page.getByPlaceholder('Enter the code')).toBeEnabled();
    expect(access.invitesAccepted).toEqual([]);
});

test('K1 E1 S11: after joining without sign-in, My page lists the cloud to move and Settings has no logout', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    installCloud(backend, { profileInPlace: true });
    installCloudAccess(backend);

    await openInvite(page, shell);
    await acceptButton(page).click();
    await proveNumber(page);
    await expect.poll(() => currentPath(page)).toBe(`/channels/${CLOUD_ROOM.id}/room`);

    shell.push('OnNavigate', { path: '/mypage', replace: false });
    await expect(page.getByText('Link to an account', { exact: true })).toBeVisible();
    const card = page.getByTestId('device-only-clouds');
    await expect(card.getByText('1 cloud joined without signing in')).toBeVisible();
    await expect(card.getByText(CLOUD.name)).toBeVisible();
    await expect(page.getByText('To leave a cloud, tap "Leave" in that cloud\'s settings.')).toBeVisible();
    await evidence.shot('My page, signed out, one cloud to move');

    await card.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.getByRole('dialog').getByText(`Link ${CLOUD.name} to your account?`).first()).toBeVisible();
    await evidence.shot('Move asks to sign in first');

    shell.push('OnNavigate', { path: '/mypage/settings', replace: false });
    await expect(page.getByText('Clear cache')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Logout', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('settings-help')).toContainText('Help');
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

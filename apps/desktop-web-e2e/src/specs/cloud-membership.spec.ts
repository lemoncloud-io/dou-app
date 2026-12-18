import type { Browser, Page } from '@playwright/test';

import { INVITE_PHONE, SANDBOX } from '../support/env';
import { feed, go, homeList, marker, message, openPlace, panel, placeTile, send, switchCloud } from '../support/app';
import { expect, ready, test } from '../support/test';

test.describe.configure({ mode: 'serial' });

const { cloud = '', place = '' } = SANDBOX;
const phone = INVITE_PHONE ?? '';
const tag = Date.now().toString(36);

const shot = (page: Page, name: string) =>
    page.screenshot({ path: test.info().outputPath(`${name}.png`), animations: 'disabled' });

const cloudSwitch = (page: Page) =>
    page.getByRole('navigation', { name: 'Clouds and places' }).getByRole('button', { name: /^Switch cloud: / });

const switched = (name: string) => new RegExp(`^Switch cloud: ${name}(,|$)`);

const inviteGuest = async (app: Page, browser: Browser, name: string): Promise<Page> => {
    await switchCloud(app, cloud);
    await openPlace(app, place);
    await expect(async () => {
        await placeTile(app, place).click({ button: 'right' });
        await app.getByRole('menuitem', { name: 'Invite by phone' }).click({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    const invite = app.getByRole('dialog', { name: `Invite to ${place}` });
    await invite.getByRole('textbox', { name: 'Name' }).fill(name);
    await invite.getByRole('textbox', { name: 'Phone number' }).fill(phone);
    await invite.getByRole('button', { name: 'Send invite' }).click();
    const ready = app.getByRole('dialog', { name: 'Invite link ready' });
    await expect(ready).toBeVisible();
    const link = await ready.getByRole('textbox', { name: 'Invite link' }).inputValue();
    expect(link).toMatch(/^https:\/\/\S+\/i\?t=\S+$/);
    await ready.getByRole('button', { name: 'Close' }).click();

    const context = await browser.newContext();
    await context.addInitScript(() =>
        sessionStorage.setItem('@chatic/config.feature.auth.inviteAcceptPhoneVerify', 'false')
    );
    const guest = await context.newPage();
    await guest.goto('/');
    await guest.getByRole('button', { name: 'I have an invite' }).click();
    await guest.getByRole('textbox', { name: 'Paste an invite link or code' }).fill(link);
    await guest.getByRole('button', { name: 'Continue', exact: true }).click();
    await guest.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 30_000 });
    const tour = guest.getByRole('dialog').filter({ hasText: 'Welcome to DoU' });
    const shell = guest.getByRole('navigation', { name: 'Navigation' });
    await expect(shell.or(tour)).toBeVisible({ timeout: 30_000 });
    if (await tour.isVisible()) await tour.getByRole('button', { name: 'Close' }).click();
    await openPlace(guest, place);
    await guest.getByRole('button', { name: 'Edit my profile here' }).click();
    const profile = guest.getByRole('dialog', { name: 'Place profile' });
    await profile.getByRole('textbox', { name: 'Nickname' }).fill(name);
    await profile.getByRole('button', { name: 'Save' }).click();
    await expect(profile).toBeHidden();
    return guest;
};

const leaveRow = (app: Page) =>
    app
        .getByRole('main')
        .locator('div')
        .filter({ hasText: phone, hasNot: app.locator('div', { hasText: phone }) })
        .first();

const openLeaves = async (app: Page) => {
    await switchCloud(app, cloud);
    await app.goto('/account/clouds');
    await app
        .getByRole('button', { name: new RegExp(cloud) })
        .first()
        .click();
    await app.getByRole('button', { name: /People who left/ }).click();
    await expect(app.getByRole('heading', { name: 'People who left' })).toBeVisible();
};

test.describe('cloud membership', () => {
    test.skip(
        !cloud || !place || !phone,
        'DESKTOP_E2E_CLOUD / DESKTOP_E2E_PLACE / DESKTOP_E2E_INVITE_PHONE are not set'
    );

    test('a member leaves the cloud, and the owner sees them under People who left', async ({ app, browser }) => {
        test.setTimeout(240_000);
        const name = `E2E Leaver ${tag}`;
        await ready(app);
        const guest = await inviteGuest(app, browser, name);
        await expect(cloudSwitch(guest)).toHaveAccessibleName(switched(cloud));

        await cloudSwitch(guest).click();
        await expect(guest.getByRole('menuitem', { name: 'Leave this cloud' })).toBeVisible();
        await shot(guest, '1-member-menu');
        await guest.getByRole('menuitem', { name: 'Leave this cloud' }).click();
        const confirm = guest.getByRole('alertdialog');
        await expect(confirm).toContainText(`Leave ${cloud}?`);
        await shot(guest, '2-member-leave-confirm');
        await confirm.getByRole('button', { name: 'Leave', exact: true }).click();
        await expect(guest.getByText('You left this cloud.', { exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(cloudSwitch(guest)).toHaveAccessibleName(switched('Home'), { timeout: 30_000 });
        await shot(guest, '3-member-left');
        await cloudSwitch(guest).click();
        await expect(guest.getByRole('menuitem', { name: cloud, exact: true })).toHaveCount(0);
        await guest.keyboard.press('Escape');
        await guest.context().close();

        await cloudSwitch(app).click();
        await expect(app.getByRole('menuitem', { name: 'Leave this cloud' })).toHaveCount(0);
        await app.keyboard.press('Escape');
        await openLeaves(app);
        await expect(leaveRow(app)).toContainText('Left on', { timeout: 20_000 });
        await shot(app, '4-owner-leaves-left');
    });

    test('the owner removes a member, their app drops the cloud, and Undo lets them back', async ({ app, browser }) => {
        test.setTimeout(300_000);
        const name = `E2E Removed ${tag}`;
        await ready(app);
        const guest = await inviteGuest(app, browser, name);
        await expect(cloudSwitch(guest)).toHaveAccessibleName(switched(cloud));

        await go(app, 'Home');
        await homeList(app).getByRole('button', { name: 'New message' }).click();
        const picker = app.getByRole('dialog', { name: 'New message' });
        await picker.getByRole('textbox', { name: 'Search by name or user ID' }).fill(name);
        await picker
            .getByRole('button', { name: new RegExp(name) })
            .first()
            .click();
        await expect(app.getByRole('main').getByRole('heading', { level: 1 })).toContainText(name, { timeout: 20_000 });
        const opener = marker('opener');
        await send(app, opener);

        await go(guest, 'DM');
        await panel(guest, 'Direct messages').getByRole('button').filter({ hasText: opener }).first().click();
        await expect(message(guest, opener)).toBeVisible();
        const reply = marker('reply');
        await send(guest, reply);
        await expect(message(app, reply)).toBeVisible({ timeout: 30_000 });

        await feed(app).getByRole('button', { name, exact: true }).last().click();
        await app.getByRole('button', { name: 'View full profile' }).click();
        const removeButton = app.getByRole('button', { name: 'Remove from cloud' });
        await expect(removeButton).toBeVisible();
        await shot(app, '5-owner-profile-remove');
        await removeButton.click();
        const confirm = app.getByRole('alertdialog');
        await expect(confirm).toContainText(`Remove ${name} from this cloud?`);
        await shot(app, '6-owner-remove-confirm');

        const dropped = (async () => {
            await expect(guest.getByText('The owner removed you from this cloud.', { exact: true })).toBeVisible({
                timeout: 30_000,
            });
            await expect(cloudSwitch(guest)).toHaveAccessibleName(switched('Home'), { timeout: 30_000 });
            await shot(guest, '7-member-removed');
        })();
        await confirm.getByRole('button', { name: 'Remove', exact: true }).click();
        const done = app.getByText(`${name} was removed from this cloud.`, { exact: true });
        await expect(done).toBeVisible({ timeout: 30_000 });
        await shot(app, '8-owner-removed-toast');
        await dropped;
        await app.getByRole('button', { name: 'Undo' }).click();
        await expect(app.getByText(`${name} can come back in.`, { exact: true })).toBeVisible({ timeout: 30_000 });
        await shot(app, '9-owner-undo');
        await guest.context().close();

        await openLeaves(app);
        await expect(leaveRow(app)).toContainText(/Removed on .*let back in on/, { timeout: 20_000 });
        await shot(app, '10-owner-leaves-after-undo');
    });
});

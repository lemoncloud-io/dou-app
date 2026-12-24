import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, CLOUD_USER, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

interface MiniAppRow {
    id: string;
    name: string;
    url: string;
    state$: { use: 'on' | 'off' };
    status: 'active' | 'inactive';
    uid: string;
}

const LINK = 'https://lunch-picker.e2e.test/';

const grid = (page: Page) => page.getByRole('list', { name: 'All', exact: true });

const tile = (page: Page, name: string) => grid(page).getByRole('button', { name: new RegExp(`^${name}\\b`) });

test('a member registers a mini app in two steps and finds it first in the grid, marked as theirs', async ({
    page,
    backend,
    evidence,
}) => {
    const kept: MiniAppRow[] = [
        {
            id: 'm-shop',
            name: 'Team Shop',
            url: 'https://team-shop.e2e.test/',
            state$: { use: 'on' },
            status: 'active',
            uid: '2999999',
        },
    ];
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, {
        'miniapp.list': () => ({ list: kept, total: kept.length, page: 0, limit: 10 }),
        'miniapp.create': data => {
            const { name, url } = data as { name: string; url: string };
            const row: MiniAppRow = {
                id: `m-${kept.length + 1}`,
                name,
                url,
                state$: { use: 'on' },
                status: 'active',
                uid: CLOUD_USER.uid,
            };
            kept.push(row);
            return row;
        },
    });

    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();

    await page.getByRole('navigation').getByRole('button', { name: 'Mini apps' }).click();
    await expect(tile(page, 'Team Shop')).toBeVisible();
    await expect(grid(page).getByRole('button')).toHaveText([/Raise DoU\s*DoU$/, /DoU$/, /DoU$/, /Team Shop$/]);
    await evidence.shot('The grid: DoU pages first, then the cloud mini apps');

    await page.getByRole('button', { name: /^Register a mini app/ }).click();
    await expect(page.getByText('Step 1 of 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

    await page.getByRole('textbox', { name: 'Mini app address (URL)' }).fill('http://lunch-picker.e2e.test/');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText("That address isn't valid. Enter one that starts with https://")).toBeVisible();
    await evidence.shot('Step 1: an address that is not https is refused under the field');

    await page.getByRole('textbox', { name: 'Mini app address (URL)' }).fill(LINK);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText(/^Couldn't read the link's details\./)).toBeVisible();
    await evidence.shot('Step 1: the link could not be read, entering by hand is offered');

    await page.getByRole('button', { name: 'Enter by hand', exact: true }).click();
    await expect(page.getByText('Step 2 of 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Register', exact: true })).toBeDisabled();
    await page.getByRole('textbox', { name: 'Mini app name' }).fill('Lunch Picker');
    await evidence.shot('Step 2: the name and the link');
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(tile(page, 'Lunch Picker')).toBeVisible();
    await expect(grid(page).getByRole('button')).toHaveText([
        /DoU$/,
        /DoU$/,
        /DoU$/,
        /Lunch Picker\s*Mine$/,
        /Team Shop$/,
    ]);
    await evidence.shot('Back on the tab: the new mini app is first and marked Mine');

    expect(backend.sentAt(CLOUD.wss, 'miniapp.create').map(frame => frame.data)).toEqual([
        { name: 'Lunch Picker', url: LINK },
    ]);
});

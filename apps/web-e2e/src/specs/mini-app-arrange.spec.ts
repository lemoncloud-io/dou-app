import type { Locator, Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const row = (id: string, name: string) => ({
    id,
    name,
    url: `https://${id}.apps.chatic.io/`,
    state$: { use: 'on' },
    status: 'active',
    uid: '2999999',
});

const list = (page: Page, name: string) => page.getByRole('list', { name, exact: true });
const tile = (from: Locator, name: string) => from.getByRole('button', { name: new RegExp(`^${name}\\b`) });
const expectOrder = (from: Locator, names: string[]) =>
    expect(from.getByRole('listitem')).toHaveText(names.map(name => new RegExp(name)));

const DOU = ['Raise DoU', 'Closer Word', 'DoU, 45'];

const middle = async (tile: Locator) => {
    const box = await tile.boundingBox();
    if (!box) throw new Error('a tile is not drawn');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const STEPS = 8;
const HOLD_MS = 350;
const CLICKS_BACK_MS = 150;

const drag = async (page: Page, browserName: string, from: Locator, to: Locator) => {
    const [a, b] = [await middle(from), await middle(to)];
    const path = Array.from({ length: STEPS }, (_unused, index) => ({
        x: a.x + ((b.x - a.x) * (index + 1)) / STEPS,
        y: a.y + ((b.y - a.y) * (index + 1)) / STEPS,
    }));
    if (browserName !== 'chromium') {
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        for (const { x, y } of path) await page.mouse.move(x, y);
        await page.mouse.up();
        return;
    }
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [a]);
    await page.waitForTimeout(HOLD_MS);
    for (const point of path) await touch('touchMove', [point]);
    await touch('touchEnd', []);
};

test('the tab keeps the order and the hidden mini apps chosen on this device', async ({
    page,
    browserName,
    shell,
    backend,
    evidence,
}) => {
    const arranged = ['Team notes', ...DOU, 'Team lunch', 'Team shop'];
    const kept = ['shop', 'lunch', 'poll', 'notes'].map(id => row(id, `Team ${id}`));
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, {
        'miniapp.list': () => ({
            list: kept,
            total: kept.length,
            page: 0,
            limit: 10,
            favoriteIds: ['shop', 'lunch', 'poll'],
        }),
    });
    shell.handle('OpenSubWebView', () => ({ viewId: 'view-1' }));

    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();
    await page.getByRole('navigation').getByRole('button', { name: 'Mini apps' }).click();
    const all = list(page, 'All');
    await expect(all.getByRole('button', { name: /^Team shop\b/ })).toBeVisible();
    await expectOrder(all, [...DOU, 'Team notes', 'Team poll', 'Team lunch', 'Team shop']);

    await page.getByRole('button', { name: 'Arrange', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Arrange mini apps' })).toBeVisible();
    await expect(all.getByRole('button', { name: 'Hide Team poll' })).toBeVisible();
    await page.waitForTimeout(500);
    await drag(page, browserName, tile(all, 'Team notes'), tile(all, 'Raise DoU'));
    await expectOrder(all, ['Team notes', ...DOU, 'Team poll', 'Team lunch', 'Team shop']);
    await page.waitForTimeout(CLICKS_BACK_MS);
    await page.getByRole('button', { name: 'Hide Team poll' }).click();
    await expectOrder(list(page, 'Hidden'), ['Team poll']);
    await evidence.shot('One mini app dragged to the front and one hidden');

    await tile(all, 'Team shop').click();
    await expect(page.getByRole('heading', { name: 'Team shop' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expectOrder(list(page, 'Hidden'), ['Team poll']);
    await expectOrder(all, arranged);

    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Arrange', exact: true })).toBeVisible();
    await expectOrder(all, arranged);
    await expect(list(page, 'Favorites').getByRole('button')).toHaveText([/Team shop$/, /Team lunch$/]);
    await evidence.shot('The tab in the order chosen, without the hidden one');

    kept.push(row('fresh', 'Team fresh'));
    await page.reload();
    await expectOrder(all, ['Team fresh', ...arranged]);

    await page.goto('/miniapps/favorites');
    const favorites = list(page, 'Favorites');
    await expectOrder(favorites, ['Team shop', 'Team lunch']);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Remove Team lunch from favorites' })).toBeVisible();
    await drag(page, browserName, tile(favorites, 'Team lunch'), tile(favorites, 'Team shop'));
    await expectOrder(favorites, ['Team lunch', 'Team shop']);
    await page.waitForTimeout(CLICKS_BACK_MS);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
    await page.goto('/miniapps');
    await expectOrder(list(page, 'Favorites'), ['Team lunch', 'Team shop']);

    await page.getByRole('button', { name: 'Arrange', exact: true }).click();
    await page.getByRole('switch').click();
    await expect(page.getByText('Favorites are hidden on the mini app tab')).toBeVisible();
    await evidence.shot('The favorites turned off');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Arrange', exact: true })).toBeVisible();
    await expect(list(page, 'Favorites')).toBeHidden();
});

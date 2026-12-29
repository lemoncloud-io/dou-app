import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const DOU_TILES = [
    { id: 'dou-raise', name: 'Raise DoU', host: 'dou-raise.apps-dev.chatic.io' },
    { id: 'dou-closer-word', name: 'Closer Word', host: 'dou-closer-word.apps-dev.chatic.io' },
    { id: 'dou-sky', name: 'DoU, 45 Seconds in the Sky', host: 'dou-sky.apps-dev.chatic.io' },
];

const showTabAsList = (page: Page) =>
    page.addInitScript(() => sessionStorage.setItem('@chatic/config.feature.miniApp.tabV2', 'false'));

const openTab = (page: Page) => page.getByRole('navigation').getByRole('button', { name: 'Mini apps' }).click();

const homeRow = (page: Page) => page.getByRole('button', { name: /^Mini app home/ });

test("the mini app home on the Default Cloud lists DoU's games and opens the one picked", async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    await showTabAsList(page);
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    let opened = 0;
    shell.handle('OpenSubWebView', () => ({ viewId: `view-${++opened}` }));

    await page.goto('/');
    await openTab(page);
    await expect(homeRow(page)).toBeVisible();
    await evidence.shot('The Default Cloud has the way in to the mini app home');

    await homeRow(page).click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(1);
    const { url, params } = shell.received('OpenSubWebView')[0].data;
    expect(url).toBe('https://apps-dev.chatic.io/');
    expect(params).toMatchObject({
        cloud: { id: 'default', name: 'DoU Home' },
        user: { isOwner: false },
        miniApps: DOU_TILES,
    });

    shell.push('OnSubWebViewClosed', {
        viewId: 'view-1',
        reason: 'page',
        result: { action: 'openMiniApp', id: 'dou-raise' },
    });
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(2);
    expect(shell.received('OpenSubWebView')[1].data.url).toBe('https://dou-raise.apps-dev.chatic.io/');

    await page.goto('/mypage/settings/lab');
    await expect(page.getByRole('switch', { name: 'Place invite' })).toBeVisible();
    await expect(page.getByText('Raise DoU')).toBeHidden();
    await evidence.shot('The Lab keeps its experiments and lists no mini app');
});

test("the mini app home in a cloud lists DoU's games before the cloud's own", async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    await showTabAsList(page);
    const shop = {
        id: 'shop',
        name: 'Team Shop',
        url: 'https://shop.apps.chatic.io/',
        state$: { use: 'on' as const },
        status: 'active' as const,
    };
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, { 'miniapp.list': () => ({ list: [shop], total: 1, page: 0, limit: 10 }) });
    shell.handle('OpenSubWebView', () => ({ viewId: 'view-1' }));

    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();
    await openTab(page);
    await expect(page.getByRole('button', { name: /Team Shop/ })).toBeVisible();
    await evidence.shot('In a cloud the row stays above its own mini apps');

    await homeRow(page).click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(1);
    expect(shell.received('OpenSubWebView')[0].data.params).toMatchObject({
        miniApps: [...DOU_TILES, { id: 'shop', name: 'Team Shop', host: 'shop.apps.chatic.io' }],
    });
});

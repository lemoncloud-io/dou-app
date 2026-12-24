import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, CLOUD_USER, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const row = (id: string, name: string, uid: string) => ({
    id,
    name,
    url: `https://${id}.apps.chatic.io/`,
    state$: { use: 'on' as const },
    status: 'active' as const,
    uid,
});

const grid = (page: Page) => page.getByRole('list', { name: 'All', exact: true });

const tile = (page: Page, name: string) => grid(page).getByRole('button', { name: new RegExp(`^${name}\\b`) });

test('the menu over a running mini app edits and deletes the one I registered', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    let kept = [row('shop', 'Team Shop', '2999999'), row('lunch', 'Lunch Picker', CLOUD_USER.uid)];
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, {
        'miniapp.list': () => ({ list: kept, total: kept.length, page: 0, limit: 10 }),
        'miniapp.delete': data => {
            const { id } = data as { id: string };
            const gone = kept.find(app => app.id === id);
            kept = kept.filter(app => app.id !== id);
            return gone;
        },
    });
    let opened = 0;
    shell.handle('OpenSubWebView', () => ({ viewId: `view-${++opened}` }));

    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();
    await page.getByRole('navigation').getByRole('button', { name: 'Mini apps' }).click();

    await tile(page, 'Team Shop').click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(1);
    expect(shell.received('OpenSubWebView')[0].data.miniApp).toEqual({ name: 'Team Shop' });
    shell.push('OnSubWebViewClosed', { viewId: 'view-1', reason: 'user' });

    await tile(page, 'Lunch Picker').click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(2);
    expect(shell.received('OpenSubWebView')[1].data.miniApp).toEqual({ name: 'Lunch Picker', mine: true });
    shell.push('OnSubWebViewClosed', { viewId: 'view-2', reason: 'user', action: 'edit' });
    await expect(page.getByRole('textbox', { name: 'Mini app name' })).toHaveValue('Lunch Picker');
    await evidence.shot('Edit in the menu closes the mini app and opens its edit sheet');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mini app name' })).toBeHidden();

    await tile(page, 'Lunch Picker').click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(3);
    shell.push('OnSubWebViewClosed', { viewId: 'view-3', reason: 'user', action: 'delete' });
    await expect(tile(page, 'Lunch Picker')).toBeHidden();
    await expect(tile(page, 'Team Shop')).toBeVisible();
    await evidence.shot('Delete in the menu removes it from the grid');
});

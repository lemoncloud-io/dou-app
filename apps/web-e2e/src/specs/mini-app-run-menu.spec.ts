import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, CLOUD_USER, installCloud, ownCloud } from '../fixtures/cloud';
import { solidPng } from '../fixtures/load';
import { miniAppUploads } from '../fixtures/miniAppUploads';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

interface Row {
    id: string;
    name: string;
    url: string;
    state$: { use: 'on' | 'off' };
    status: 'active' | 'inactive';
    uid: string;
    uploadId?: string;
}

const row = (id: string, name: string, uid: string): Row => ({
    id,
    name,
    url: `https://${id}.apps.chatic.io/`,
    state$: { use: 'on' },
    status: 'active',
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
    const uploads = miniAppUploads();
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
        'miniapp.update': data => {
            const patch = data as Partial<Row> & { id: string };
            const status = patch.state$?.use === 'off' ? 'inactive' : 'active';
            kept = kept.map(app => (app.id === patch.id ? { ...app, ...patch, status } : app));
            return kept.find(app => app.id === patch.id);
        },
        ...uploads.socket,
    });
    backend.useHttp(uploads.http);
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
    expect(shell.received('OpenSubWebView')[0].data.miniApp).toEqual({
        name: 'Team Shop',
        detail: true,
        favorite: false,
    });
    shell.push('OnSubWebViewClosed', { viewId: 'view-1', reason: 'user' });

    await tile(page, 'Lunch Picker').click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(2);
    expect(shell.received('OpenSubWebView')[1].data.miniApp).toEqual({
        name: 'Lunch Picker',
        mine: true,
        detail: true,
        favorite: false,
    });
    shell.push('OnSubWebViewClosed', { viewId: 'view-2', reason: 'user', action: 'edit' });
    await expect(page.getByRole('textbox', { name: 'Mini app name' })).toHaveValue('Lunch Picker');
    await expect(page.getByRole('textbox', { name: 'Mini app address (URL)' })).toBeDisabled();
    await evidence.shot('Edit in the menu closes the mini app and opens its edit screen');

    await page
        .getByTestId('thumbnail-album-input')
        .setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: solidPng(600, 600, [70, 160, 110]) });
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Crop thumbnail' })).toBeHidden();
    await page.getByText('Private', { exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('alertdialog', { name: 'Make it private?' })).toBeVisible();
    await evidence.shot('Turning it private asks first');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByText('Public', { exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Mini app name' })).toBeHidden();
    expect(backend.sentAt(CLOUD.wss, 'miniapp.update').map(frame => frame.data)).toEqual([
        { id: 'lunch', uploadId: 'up-1' },
    ]);
    // eslint-disable-next-line no-restricted-syntax -- the thumbnail is decorative, so it has no role or name
    await expect(tile(page, 'Lunch Picker').locator('img')).toBeVisible();
    await evidence.shot('Back on the grid with the new thumbnail');

    await tile(page, 'Lunch Picker').click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(3);
    expect(shell.received('OpenSubWebView')[2].data.miniApp).toMatchObject({
        icon: 'https://bucket.e2e.test/up-1?signed=1',
    });
    shell.push('OnSubWebViewClosed', { viewId: 'view-3', reason: 'user', action: 'delete' });
    await expect(tile(page, 'Lunch Picker')).toBeHidden();
    await expect(tile(page, 'Team Shop')).toBeVisible();
    await evidence.shot('Delete in the menu removes it from the grid');
});

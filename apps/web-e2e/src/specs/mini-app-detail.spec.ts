import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, CLOUD_USER, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const row = (id: string, name: string, uid: string) => ({
    id,
    name,
    url: `https://${id}.apps.chatic.io/`,
    state$: { use: 'on' },
    status: 'active',
    uid,
    summary: `${name} in one line`,
    desc: `What ${name} does.\nAnd how.`,
    createdAt: new Date(2026, 11, 3, 12).getTime(),
    user$: { id: uid, name: 'Sunny' },
});

const favorites = (page: Page) => page.getByRole('list', { name: 'Favorites', exact: true });

test('the details open from the running menu, and a favorite is kept, shown and taken out', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const kept = [row('shop', 'Team Shop', '2999999'), row('lunch', 'Lunch Picker', CLOUD_USER.uid)];
    let favoriteIds: string[] = [];
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, {
        'miniapp.list': () => ({ list: kept, total: kept.length, page: 0, limit: 10, favoriteIds }),
        'miniapp.favorite': data => {
            const { mode, ids } = data as { mode: 'add' | 'remove'; ids: string[] };
            const others = favoriteIds.filter(id => !ids.includes(id));
            favoriteIds = mode === 'add' ? [...ids, ...others] : others;
            return { favoriteIds };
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

    const grid = page.getByRole('list', { name: 'All', exact: true });
    await expect(favorites(page)).toBeHidden();
    await grid.getByRole('button', { name: /^Team Shop\b/ }).click();
    await expect.poll(() => shell.received('OpenSubWebView').length).toBe(1);
    expect(shell.received('OpenSubWebView')[0].data.miniApp).toEqual({
        name: 'Team Shop',
        detail: true,
        favorite: false,
    });
    shell.push('OnSubWebViewClosed', { viewId: 'view-1', reason: 'user', action: 'detail', favorite: true });

    await expect(page.getByRole('heading', { name: 'Team Shop' })).toBeVisible();
    await expect(page.getByText('2026.12.03')).toBeVisible();
    await expect(page.getByText('Sunny')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Favorite', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await evidence.shot('The details of a mini app someone else registered, just made a favorite');

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(favorites(page).getByRole('button')).toHaveText([/Team Shop$/]);
    await evidence.shot('The favorite is on the tab');

    await page.goto('/miniapps/favorites');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('button', { name: 'Remove Team Shop from favorites' }).click();
    await expect(page.getByText('No favorite mini apps yet')).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Remove Team Shop from favorites' })).toBeVisible();
    await evidence.shot('Editing the favorites, with one put back');

    await page.getByRole('button', { name: 'Remove Team Shop from favorites' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeHidden();
    expect(backend.sentAt(CLOUD.wss, 'miniapp.favorite').map(frame => frame.data)).toEqual([
        { mode: 'add', ids: ['shop'] },
        { mode: 'remove', ids: ['shop'] },
    ]);
});

import type { Page } from '@playwright/test';

import { CLOUD, CLOUD_ROOM, CLOUD_USER, installCloud, ownCloud } from '../fixtures/cloud';
import { dmRoom, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const row = (id: string, name: string, uid: string) => ({
    id,
    name,
    url: `https://${id}.e2e.test/`,
    state$: { use: 'on' },
    status: 'active',
    uid,
});

const box = (page: Page) => page.getByRole('searchbox', { name: 'Search DoU mini apps' });
const results = (page: Page) => page.getByRole('list', { name: 'Search results' });

test('a member finds a mini app by name, and the keyword is kept for next time', async ({
    page,
    backend,
    evidence,
}) => {
    const kept = [row('team-vote', 'Team Vote', '2999999'), row('lunch-vote', 'Lunch Vote', CLOUD_USER.uid)];
    backend.useSocket(roomsSocket(backend, [dmRoom()]));
    ownCloud(backend);
    installCloud(backend, { profileInPlace: true });
    backend.useSocketAt(CLOUD.wss, {
        'miniapp.list': () => ({ list: kept, total: kept.length, page: 0, limit: 10 }),
    });

    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Switch Cloud', exact: true }).click();
    await page
        .getByRole('dialog', { name: 'Clouds' })
        .getByRole('button', { name: new RegExp(`^\\S ${CLOUD.name}\\b`) })
        .click();
    await expect(roomRow(page, CLOUD_ROOM.name)).toBeVisible();

    await page.getByRole('navigation').getByRole('button', { name: 'Mini apps' }).click();
    await expect(page.getByText('Team Vote')).toBeVisible();
    await evidence.shot('The tab: search sits in the header');
    await page.getByRole('button', { name: 'Search mini apps' }).click();
    await expect(box(page)).toBeFocused();

    await box(page).fill('vote');
    await expect(page.getByText('2 results')).toBeVisible();
    await expect(results(page).getByRole('button')).toHaveText([/Lunch Vote\s*Mine$/, /Team Vote$/]);
    await expect(results(page).getByTestId('mini-app-badge')).toHaveCSS('opacity', '1');
    await evidence.shot('Results: newest first, mine marked');
    await box(page).press('Enter');

    const clear = page.getByRole('button', { name: 'Clear search' });
    await expect(clear).toBeInViewport({ ratio: 1 });
    await clear.click();
    await expect(box(page)).toHaveValue('');
    await expect(box(page)).toBeFocused();

    await box(page).fill('raisedou');
    await expect(results(page).getByRole('button')).toHaveText([/Raise DoU\s*DoU$/]);

    await box(page).fill('flower shop');
    await expect(page.getByText('No DoU mini apps match “flower shop”')).toBeVisible();
    await evidence.shot('Nothing matches');
    await page.getByText('Clear search', { exact: true }).click();
    await expect(box(page)).toHaveValue('');
    await expect(box(page)).toBeFocused();

    await expect(page.getByRole('heading', { name: 'Recent searches' })).toBeVisible();
    await evidence.shot('The empty box: the keyword searched with Enter is kept');
    await page.getByRole('button', { name: 'vote', exact: true }).click();
    await expect(page.getByText('2 results')).toBeVisible();

    await page.reload();
    await expect(box(page)).toHaveValue('vote');
    await box(page).fill('');
    await page.getByRole('button', { name: 'Remove vote from recent searches' }).click();
    await expect(page.getByRole('heading', { name: 'Recent searches' })).toBeHidden();
});

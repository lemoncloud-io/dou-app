import type { Page } from '@playwright/test';

import type { FakeBackend } from '../fixtures/backend';
import { GUEST_NICK, SELF_CHANNEL } from '../fixtures/guest';
import { chatSendSocket, DM_CHANNEL, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { composer, currentPath, historyIndex, home, messageInRoom, pressBack } from '../support/app';
import type { FakeShell } from '../support/fake-shell/fakeShell';
import { expect, test } from '../support/test';

const SHARE_ID = '3f2b8c1e-9a4d-4c7b-8e21-5d6f7a8b9c0d';
const SHARED_LINK = 'https://example.com/shared-from-safari';

const sharePath = (hints = '') => `/share?id=${SHARE_ID}${hints}`;
const sheet = (page: Page) => page.getByRole('dialog');
const roomChoice = (page: Page, name: string) => sheet(page).getByRole('checkbox', { name: new RegExp(name) });

const holdShare = (shell: FakeShell) => {
    shell.handle('FetchShareIntake', () => ({ id: SHARE_ID, items: [], refused: [], text: SHARED_LINK }));
    shell.handle('ReleaseShareIntake', () => ({}));
};

const setUp = (backend: FakeBackend) => {
    const rooms = [dmRoom()];
    const send = chatSendSocket(rooms);
    backend.useSocket({ ...roomsSocket(backend, rooms), ...send.handlers });
    return send;
};

test('a share that opens the app comes up over home, and closing it leaves home as it was', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    setUp(backend);
    holdShare(shell);
    shell.push('OnNavigate', { path: sharePath(), replace: false });

    await page.goto('/');

    await expect(sheet(page).getByText(SHARED_LINK)).toBeVisible();
    await expect(page.getByText(DM_FIRST_MESSAGE)).toBeAttached();
    expect(await currentPath(page)).toBe('/');
    await evidence.shot('Share sheet over home, opened by a share');

    await sheet(page)
        .getByRole('button', { name: /close|닫기/i })
        .click();

    await expect(sheet(page)).toHaveCount(0);
    await expect(home(page)).toBeVisible();
    expect(await historyIndex(page)).toBe(0);
    await expect
        .poll(() => shell.received('ReleaseShareIntake').map(message => message.data))
        .toEqual([{ id: SHARE_ID, discard: true }]);
});

test('a share while a room is open comes up over that room, and closing it stays in the room', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    setUp(backend);
    holdShare(shell);
    await page.goto('/');
    await page.getByText(MINA.nick).first().click();
    await expect(messageInRoom(page, DM_FIRST_MESSAGE)).toBeVisible();
    const depth = await historyIndex(page);

    shell.push('OnNavigate', { path: sharePath(), replace: false });

    await expect(sheet(page).getByText(SHARED_LINK)).toBeVisible();
    expect(await currentPath(page)).toBe(`/channels/${DM_CHANNEL.id}/room`);
    await evidence.shot('Share sheet over the open room');

    pressBack(shell);

    await expect(sheet(page)).toHaveCount(0);
    await expect(composer(page)).toBeVisible();
    expect(await historyIndex(page)).toBe(depth);
    await expect
        .poll(() => shell.received('ReleaseShareIntake').map(message => message.data))
        .toEqual([{ id: SHARE_ID, discard: true }]);
});

test('a notification opened while the share sheet is up closes the sheet and lands in its room', async ({
    page,
    shell,
    backend,
}) => {
    setUp(backend);
    holdShare(shell);
    shell.push('OnNavigate', { path: sharePath(), replace: false });
    await page.goto('/');
    await expect(sheet(page).getByText(SHARED_LINK)).toBeVisible();

    shell.push('OnNavigate', { path: `/channels/${DM_CHANNEL.id}/room`, replace: false });

    await expect(sheet(page)).toHaveCount(0);
    await expect(composer(page)).toBeVisible();
    expect(await currentPath(page)).toBe(`/channels/${DM_CHANNEL.id}/room`);
    await expect
        .poll(() => shell.received('ReleaseShareIntake').map(message => message.data))
        .toEqual([{ id: SHARE_ID, discard: true }]);
});

test('handed over by the share sheet: says why, picks the rooms left, and keeps the room already sent to', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const send = setUp(backend);
    holdShare(shell);
    shell.push('OnNavigate', {
        path: sharePath(
            `&why=partial&to=${encodeURIComponent(DM_CHANNEL.id)}&sent=${encodeURIComponent(SELF_CHANNEL.id)}`
        ),
        replace: false,
    });

    await page.goto('/');

    await expect(
        sheet(page)
            .getByRole('status')
            .filter({ hasText: /share sheet|공유 시트/i })
    ).toBeVisible();
    await expect(roomChoice(page, MINA.nick)).toHaveAttribute('aria-checked', 'true');
    const alreadySent = roomChoice(page, GUEST_NICK);
    await expect(alreadySent).toBeDisabled();
    await expect(alreadySent).toHaveAttribute('aria-checked', 'false');
    await evidence.shot('Handed over: the rest picked, the room already sent to marked');

    await sheet(page)
        .getByRole('button', { name: /send to 1|1곳에 보내기/i })
        .click();

    await expect.poll(() => send.sends).toEqual([{ channelId: DM_CHANNEL.id, content: SHARED_LINK }]);
    await expect(composer(page)).toBeVisible();
    expect(await currentPath(page)).toBe(`/channels/${DM_CHANNEL.id}/room`);
    await expect(page.getByText(SHARED_LINK)).toBeVisible();
    await evidence.shot('Sent to one room: the room opens with the message');
    await expect
        .poll(() => shell.received('ReleaseShareIntake').map(message => message.data))
        .toEqual([{ id: SHARE_ID, discard: false }]);
});

test('a share sent to several rooms closes over the screen it came from and offers to open the first', async ({
    page,
    shell,
    backend,
    evidence,
}) => {
    const send = setUp(backend);
    holdShare(shell);
    shell.push('OnNavigate', { path: sharePath(), replace: false });
    await page.goto('/');
    await expect(sheet(page).getByText(SHARED_LINK)).toBeVisible();

    await roomChoice(page, GUEST_NICK).click();
    await roomChoice(page, MINA.nick).click();
    await sheet(page)
        .getByRole('button', { name: /send to 2|2곳에 보내기/i })
        .click();

    await expect.poll(() => send.sends.length).toBe(2);
    await expect(sheet(page)).toHaveCount(0);
    await expect(home(page)).toBeVisible();
    const view = page.getByRole('button', { name: /^(view|보기)$/i });
    await expect(view).toBeVisible();
    await evidence.shot('Sent to several rooms: home with a View notice');

    await view.click();

    await expect.poll(() => currentPath(page)).toMatch(/^\/channels\/.+\/room$/);
});

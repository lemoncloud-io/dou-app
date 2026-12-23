import { chatView, DM_CHANNEL, dmRoom, historyLine, MINA, roomsSocket } from '../fixtures/rooms';
import { composer, home, roomRow } from '../support/app';
import { expect, test } from '../support/test';

const ROOT = 'When do we deploy?';
const REPLY = 'Deploy went out at two';

const minaRoom = () => {
    const room = dmRoom();
    room.chats = [
        ...Array.from({ length: 18 }, (_, index) => chatView(DM_CHANNEL.id, index + 1, historyLine(index + 1))),
        chatView(DM_CHANNEL.id, 19, ROOT),
        Object.assign(chatView(DM_CHANNEL.id, 20, REPLY), { parentId: `${DM_CHANNEL.id}:19` }),
    ];
    room.channel.chatNo = 20;
    return room;
};

test('a reply found from home search says where it lives and opens its subject in the room, back to search', async ({
    page,
    backend,
    evidence,
}) => {
    backend.useSocket(roomsSocket(backend, [minaRoom()]));

    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await roomRow(page, MINA.nick).click();
    await expect(composer(page)).toBeVisible();
    await page.goBack();
    await expect(home(page)).toBeVisible();

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByPlaceholder('Search by room name or place').fill('deploy');
    await page.getByRole('button', { name: new RegExp(REPLY) }).click();

    await expect(page).toHaveURL(new RegExp(`/channels/${DM_CHANNEL.id}/thread/19`));
    const source = page.getByTestId('thread-source');
    await expect(source).toContainText(MINA.nick);
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="20"][data-highlight]')).toBeVisible();
    await evidence.shot('a thread opened from search says which room and day its subject is from');

    await source.getByRole('button', { name: 'View in chat' }).click();
    await expect(page).toHaveURL(new RegExp(`/channels/${DM_CHANNEL.id}/room`));
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="19"][data-highlight]')).toBeVisible();
    await evidence.shot('the subject scrolled to and highlighted in its room');

    await page.goBack();
    await expect(page).toHaveURL(/\/search\?q=deploy$/);
    await expect(page.getByRole('button', { name: new RegExp(REPLY) })).toBeVisible();
});

test('a thread opened from its room carries no source line', async ({ page, backend }) => {
    backend.useSocket(roomsSocket(backend, [minaRoom()]));

    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await expect(composer(page)).toBeVisible();
    await page.getByText(/1 comment/).click();

    await expect(page).toHaveURL(new RegExp(`/channels/${DM_CHANNEL.id}/thread/19`));
    await expect(page.getByText(REPLY)).toBeVisible();
    await expect(page.getByTestId('thread-source')).toHaveCount(0);
});

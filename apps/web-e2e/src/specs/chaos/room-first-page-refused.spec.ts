import { SocketRefusal } from '../../fixtures/backend';
import { DM_FIRST_MESSAGE, dmRoom, feedPage, MINA, roomsSocket } from '../../fixtures/rooms';
import { composer, roomRow } from '../../support/app';
import { expect, test } from '../../support/test';

const ROOM_INTRO = 'Start a 1:1 conversation.';

test(
    'a room whose first page the relay refuses offers a retry, not an empty room, and the retry fills it',
    { tag: '@chaos' },
    async ({ page, backend, chaos, evidence }) => {
        const room = dmRoom();
        let refusing = true;
        backend.useSocket({
            ...roomsSocket(backend, [room]),
            'chat.feed': data => {
                if (refusing) throw new SocketRefusal('500 INTERNAL SERVER ERROR - feed unavailable');
                return feedPage(room.chats, data);
            },
        });
        await page.goto('/');
        await roomRow(page, MINA.nick).click();
        await expect(composer(page)).toBeVisible();

        const retry = page.getByRole('button', { name: "Couldn't load the messages. Tap to try again." });
        await expect(retry).toBeVisible({ timeout: 15_000 });
        await expect(page.getByText(ROOM_INTRO, { exact: true })).toHaveCount(0);
        await expect(page.getByText(DM_FIRST_MESSAGE)).toHaveCount(0);
        await evidence.shot('first page refused: a retry, not an empty room');

        const feedsBeforeRetry = backend.sent('chat.feed').length;
        refusing = false;
        await retry.click();

        await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible({ timeout: 15_000 });
        chaos.recovered('room history loaded after the retry');
        expect(backend.sent('chat.feed').length).toBeGreaterThan(feedsBeforeRetry);
        await expect(retry).toHaveCount(0);
        await expect(composer(page)).toBeEditable();
        await evidence.shot('after the retry: the room shows its history');
    }
);

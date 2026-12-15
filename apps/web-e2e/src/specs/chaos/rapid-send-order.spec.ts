import { chatSendSocket, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { composer } from '../../support/app';
import { expect, test } from '../../support/test';

const TYPED = ['one', 'two', 'three dots…', 'four', 'five'];
const HELD_MS = 5000;

test(
    'messages sent in quick succession reach the server in the order typed while the first reply is held',
    { tag: '@chaos' },
    async ({ page, backend, chaos, evidence }) => {
        const room = dmRoom();
        const relay = chatSendSocket([room]);
        backend.useSocket({ ...roomsSocket(backend, [room]), ...relay.handlers });
        await page.goto('/');
        await page.getByText(MINA.nick).first().click();
        await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible();

        chaos.latency(HELD_MS, { socket: ['chat.send'], times: 1 });
        const send = page.getByRole('button', { name: 'Send', exact: true });
        for (const text of TYPED) {
            await composer(page).fill(text);
            await send.click();
        }
        expect(relay.sends).toEqual([]);

        for (const text of TYPED) await expect(page.getByText(text, { exact: true })).toBeVisible();
        await evidence.shot('first reply held: every message is already on screen, none numbered yet');

        await expect.poll(() => relay.sends.map(sent => sent.content), { timeout: 20_000 }).toEqual(TYPED);
        chaos.recovered('all five numbered, in the order typed');

        const numbered = room.chats.filter(chat => TYPED.includes(String(chat.content)));
        expect(numbered.map(chat => chat.content)).toEqual(TYPED);
        const firstNo = Number(numbered[0].chatNo);
        expect(numbered.map(chat => chat.chatNo)).toEqual(TYPED.map((_, index) => firstNo + index));

        await expect(page.getByText('Failed', { exact: true })).toHaveCount(0);
        const tops = await Promise.all(
            TYPED.map(async text => (await page.getByText(text, { exact: true }).boundingBox())?.y ?? -1)
        );
        expect(tops).toEqual([...tops].sort((a, b) => a - b));
        await evidence.shot('delivered: the feed lists them in the order typed');
    }
);

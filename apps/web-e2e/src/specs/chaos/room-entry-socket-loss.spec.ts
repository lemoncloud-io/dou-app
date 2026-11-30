import { chatView, DM_CHANNEL, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { composer, home, roomRow } from '../../support/app';
import { expect, test } from '../../support/test';

const WRITTEN_DURING_OUTAGE = 'Did the tunnel eat my message?';

test(
    'a room opened while the relay is down opens, and fills in once the socket is back',
    { tag: '@chaos' },
    async ({ page, backend, chaos, evidence }) => {
        const room = dmRoom();
        backend.useSocket(roomsSocket(backend, [room]));
        await page.goto('/');
        await expect(roomRow(page, MINA.nick)).toBeVisible();

        const outage = 6_000;
        await chaos.dropSocket({ downFor: outage });
        room.chats.push(chatView(DM_CHANNEL.id, 2, WRITTEN_DURING_OUTAGE));
        room.channel.chatNo = 2;
        await roomRow(page, MINA.nick).click();
        await expect(composer(page)).toBeVisible();
        expect(backend.connections).toBe(1);
        await expect(page.getByRole('heading', { name: 'An Error Occurred' })).toHaveCount(0);
        await evidence.shot('relay down: the room is open, its history not yet loaded');

        await expect.poll(() => backend.connections, { timeout: outage + 15_000 }).toBeGreaterThan(1);
        chaos.recovered('relay socket reopened');
        await expect(page.getByText(WRITTEN_DURING_OUTAGE)).toBeVisible({ timeout: 15_000 });
        await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible();
        chaos.recovered('room history loaded on the new socket');
        expect(backend.sent('chat.feed').some(frame => frame.connection > 1)).toBe(true);
        await expect(composer(page)).toBeVisible();
        await evidence.shot('relay back: the room caught up on the same screen');

        await page.goBack();
        await expect(home(page)).toBeVisible();
        await expect(roomRow(page, MINA.nick)).toHaveCount(1);
    }
);

for (const closeAfterMs of [0, 5, 10]) {
    test(
        `the relay closing ${closeAfterMs} ms after a room is tapped leaves the room open, not the error screen`,
        { tag: '@chaos' },
        async ({ page, backend, evidence }) => {
            await page.addInitScript(() => {
                const NativeWebSocket = window.WebSocket;
                const relaySockets: WebSocket[] = [];
                (window as unknown as { __e2eRelaySockets: WebSocket[] }).__e2eRelaySockets = relaySockets;
                window.WebSocket = class extends NativeWebSocket {
                    constructor(url: string | URL, protocols?: string | string[]) {
                        super(url, protocols);
                        if (!String(url).includes(location.host)) relaySockets.push(this);
                    }
                } as typeof WebSocket;
            });
            const room = dmRoom();
            backend.useSocket(roomsSocket(backend, [room]));
            await page.goto('/');
            await expect(home(page)).toBeVisible();
            await expect(roomRow(page, MINA.nick)).toBeVisible();

            await roomRow(page, MINA.nick).evaluate((row, delay) => {
                (row as HTMLElement).click();
                setTimeout(() => {
                    const sockets = (window as unknown as { __e2eRelaySockets: WebSocket[] }).__e2eRelaySockets;
                    for (const socket of sockets) socket.close(4000, 'e2e: the network went away');
                }, delay);
            }, closeAfterMs);

            await page.waitForTimeout(1_000);
            await expect(composer(page)).toBeVisible();
            await expect(page.getByRole('heading', { name: 'An Error Occurred' })).toHaveCount(0);
            await evidence.shot('relay closed as the room opened: the room stays on screen');
        }
    );
}

import type { Page } from '@playwright/test';

import type { FakeBackend, SocketHandler } from '../../fixtures/backend';
import type { FixtureRoom } from '../../fixtures/rooms';
import { chatSendSocket, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { composer } from '../../support/app';
import { expect, test } from '../../support/test';

const TEXT = 'Sent once, stored badly';
const TRIES = 2;
const BRIDGE_TIMEOUT_MS = 15_000;
const APP_WAIT = { timeout: BRIDGE_TIMEOUT_MS * TRIES + 5_000 };
const SCENARIO_TIMEOUT_MS = 90_000;

type StoreProbe = { refused: number; stored: number };

const CASES = [
    { name: 'one confirmed write fails', failures: 1, expected: { refused: 1, stored: 1 } },
    { name: 'every confirmed write fails', failures: Number.MAX_SAFE_INTEGER, expected: { refused: TRIES, stored: 0 } },
];

const socketFor = (backend: FakeBackend, room: FixtureRoom): Record<string, SocketHandler> => {
    const handlers = roomsSocket(backend, [room]);
    return {
        ...handlers,
        'join.get': (data, frame) => {
            const { id = '', channelId } = (data ?? {}) as { id?: string; channelId?: string };
            return handlers['join.get']({ channelId: channelId ?? id.split('@')[0] }, frame);
        },
    };
};

const openRoom = async (page: Page) => {
    await page.goto('/');
    await page.getByText(MINA.nick).first().click();
    await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible();
};

const send = async (page: Page) => {
    await composer(page).fill(TEXT);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
};

const expectNoRetry = async (page: Page) => {
    await expect(page.getByText('Failed', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
};

for (const { name, failures, expected } of CASES) {
    test(
        `in the app, a message the relay accepted is sent once and offers no Retry when ${name}`,
        { tag: '@chaos' },
        async ({ page, backend, shell, chaos, evidence }) => {
            test.setTimeout(SCENARIO_TIMEOUT_MS);
            const room = dmRoom();
            const relay = chatSendSocket([room]);
            backend.useSocket({ ...socketFor(backend, room), ...relay.handlers });
            const save = shell.cache.handlers().SaveCacheData;
            if (!save) throw new Error('the fake shell answers no SaveCacheData');
            const probe: StoreProbe = { refused: 0, stored: 0 };
            shell.handle('SaveCacheData', (data, message) => {
                const row = data.item as { content?: string; chatNo?: number };
                const confirmed = data.type === 'chat' && row.content === TEXT && !!row.chatNo;
                if (confirmed && probe.refused < failures) {
                    probe.refused += 1;
                    return new Promise<never>(() => undefined);
                }
                if (confirmed) probe.stored += 1;
                return save(data, message);
            });

            await openRoom(page);
            await send(page);
            await expect.poll(() => probe, APP_WAIT).toEqual(expected);
            await expect(page.getByText(TEXT, { exact: true })).toHaveCount(expected.stored, APP_WAIT);
            await expectNoRetry(page);
            expect(relay.sends.map(sent => sent.content)).toEqual([TEXT]);
            await evidence.shot(`app, ${name}: no Retry on a message the relay has`);

            await openRoom(page);
            await expect(page.getByText(TEXT, { exact: true })).toHaveCount(1);
            await expectNoRetry(page);
            expect(relay.sends.map(sent => sent.content)).toEqual([TEXT]);
            chaos.recovered('message sent once and back in the room');
            await evidence.shot(`app, ${name}: one row after the room is opened again`);
        }
    );
}

test.describe('in a browser tab', () => {
    test.use({ inApp: false });

    for (const { name, failures, expected } of CASES) {
        test(
            `a message the relay accepted is sent once and offers no Retry when ${name}`,
            { tag: '@chaos' },
            async ({ page, backend, chaos, evidence }) => {
                const room = dmRoom();
                const relay = chatSendSocket([room]);
                backend.useSocket({ ...socketFor(backend, room), ...relay.handlers });
                await page.addInitScript(
                    ([text, limit]) => {
                        const probe = { refused: 0, stored: 0 };
                        (window as unknown as { __storeProbe: StoreProbe }).__storeProbe = probe;
                        const put = IDBObjectStore.prototype.put;
                        IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
                            const row = value as { type?: string; chat_no?: number; data?: { content?: string } };
                            const confirmed = row?.type === 'chat' && row.data?.content === text && !!row.chat_no;
                            if (confirmed && probe.refused < limit) {
                                probe.refused += 1;
                                throw new DOMException('injected: the disk refused the write', 'UnknownError');
                            }
                            if (confirmed) probe.stored += 1;
                            return key === undefined ? put.call(this, value) : put.call(this, value, key);
                        };
                    },
                    [TEXT, failures] as const
                );
                const probe = () =>
                    page.evaluate(() => (window as unknown as { __storeProbe: StoreProbe }).__storeProbe);

                await openRoom(page);
                await send(page);
                await expect.poll(probe).toEqual(expected);
                await expect(page.getByText(TEXT, { exact: true })).toHaveCount(expected.stored);
                await expectNoRetry(page);
                expect(relay.sends.map(sent => sent.content)).toEqual([TEXT]);
                chaos.recovered('message sent once, no Retry offered');
                await evidence.shot(`browser, ${name}: no Retry on a message the relay has`);
            }
        );
    }
});

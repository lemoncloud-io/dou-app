import { chatSendSocket, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { composer } from '../../support/app';
import { expect, test } from '../../support/test';

const TYPED = ['one', 'two', 'three'];
const SLOW_READ_MS = 200;
const PENDING_PREFIX = 'optimistic-chat-send-';

type Peak = { counts: Record<string, number>; stop: boolean };

test(
    'a sent message stays one row while the cache is slow to drop its optimistic copy',
    { tag: '@chaos' },
    async ({ page, backend, shell, chaos, evidence }) => {
        const fetchRow = shell.cache.handlers().FetchCacheData;
        if (!fetchRow) throw new Error('the fake shell answers no FetchCacheData');
        let slowReads = 0;
        shell.handle('FetchCacheData', async (data, message) => {
            if (data.type === 'chat' && data.id.startsWith(PENDING_PREFIX)) {
                slowReads += 1;
                await new Promise(resolve => setTimeout(resolve, SLOW_READ_MS));
            }
            return fetchRow(data, message);
        });
        const room = dmRoom();
        const relay = chatSendSocket([room]);
        backend.useSocket({ ...roomsSocket(backend, [room]), ...relay.handlers });
        await page.goto('/');
        await page.getByText(MINA.nick).first().click();
        await expect(page.getByText(DM_FIRST_MESSAGE)).toBeVisible();

        await page.evaluate(typed => {
            const peak: Peak = { counts: {}, stop: false };
            const tick = () => {
                if (peak.stop) return;
                const texts = Array.from(document.querySelectorAll('[data-chat-no]'), row => row.textContent ?? '');
                for (const line of typed) {
                    const seen = texts.filter(text => text.includes(line)).length;
                    peak.counts[line] = Math.max(peak.counts[line] ?? 0, seen);
                }
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
            (window as unknown as { __rowPeak: Peak }).__rowPeak = peak;
        }, TYPED);

        chaos.latency(60, { socket: ['chat.send'] });
        const send = page.getByRole('button', { name: 'Send', exact: true });
        for (const text of TYPED) {
            await composer(page).fill(text);
            await send.click();
        }

        await expect.poll(() => relay.sends.map(sent => sent.content)).toEqual(TYPED);
        await page.waitForTimeout(SLOW_READ_MS * 3);
        expect(slowReads, 'reads of a pending row the shell held back').toBeGreaterThanOrEqual(TYPED.length);
        chaos.recovered('every send confirmed and its optimistic copy dropped');
        await evidence.shot('confirmed: each message is one row');

        const peak = await page.evaluate(() => {
            const probe = (window as unknown as { __rowPeak: Peak }).__rowPeak;
            probe.stop = true;
            return probe.counts;
        });
        expect(peak, 'the most rows any one sent message had on screen at once').toEqual(
            Object.fromEntries(TYPED.map(line => [line, 1]))
        );
        for (const text of TYPED) await expect(page.getByText(text, { exact: true })).toHaveCount(1);
    }
);

import { chatSendSocket, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { composer, messageInRoom, roomRow } from '../support/app';
import { expect, test } from '../support/test';

type Sample = { label: string; progress: number; box: number; natural: number; overflowX: number };
type Probe = { samples: Sample[]; stop: boolean };

const CODE_LINE = `const aVeryLongIdentifierThatDoesNotWrap = ${'x'.repeat(100)};`;

const LINES = [
    'one',
    'two',
    'three, which is long enough to wrap onto a second and maybe a third line in a phone-width room',
    `\`\`\`\n${CODE_LINE}\n\`\`\``,
    'five',
];

test('five messages sent back to back stack in without being cut, widened or snapping', async ({
    page,
    backend,
    evidence,
}) => {
    const room = dmRoom();
    const relay = chatSendSocket([room]);
    const send = relay.handlers['chat.send'];
    const sameMinute = Date.now();
    backend.useSocket({
        ...roomsSocket(backend, [room]),
        ...relay.handlers,
        'chat.send': (data, frame) =>
            new Promise(resolve =>
                setTimeout(() => {
                    const row = send(data, frame) as { createdAt: number; updatedAt: number };
                    row.createdAt = row.updatedAt = sameMinute;
                    resolve(row);
                }, 90)
            ),
    });
    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await expect(messageInRoom(page, DM_FIRST_MESSAGE)).toBeVisible();

    await page.evaluate(() => {
        const probe: Probe = { samples: [], stop: false };
        const naturalHeight = (row: Element): number => {
            let node: Element | null = row;
            while (node && node.childElementCount === 1) {
                const style = getComputedStyle(node);
                if (node !== row && style.overflow !== 'hidden' && style.clipPath === 'none') break;
                node = node.firstElementChild;
            }
            if (!node) return 0;
            const style = getComputedStyle(node);
            return node.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
        };
        const scrollerOf = (el: Element): Element => {
            let node: Element | null = el.parentElement;
            while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
            return node ?? document.documentElement;
        };
        const tick = () => {
            if (probe.stop) return;
            for (const animation of document.getAnimations()) {
                const target = (animation.effect as KeyframeEffect | null)?.target;
                if (!(target instanceof HTMLElement) || !target.parentElement?.className.includes('flex-col-reverse')) {
                    continue;
                }
                const scroller = scrollerOf(target);
                probe.samples.push({
                    label: (target.textContent ?? '').slice(0, 12),
                    progress: animation.effect?.getComputedTiming().progress ?? 1,
                    box: target.getBoundingClientRect().height,
                    natural: naturalHeight(target),
                    overflowX: scroller.scrollWidth - scroller.clientWidth,
                });
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        (window as unknown as { __stackIn: Probe }).__stackIn = probe;
    });

    const field = composer(page);
    for (const line of LINES) {
        await field.fill(line);
        await page.getByRole('button', { name: 'Send', exact: true }).click();
    }
    await page.waitForTimeout(80);
    await evidence.shot('mid-flight: the newest rows are still opening');

    await expect.poll(() => relay.sends.map(s => s.content)).toHaveLength(LINES.length);
    await page.waitForTimeout(600);
    await evidence.shot('settled: every bubble whole, time and status on the last row');

    const samples = await page.evaluate(() => {
        const probe = (window as unknown as { __stackIn: Probe }).__stackIn;
        probe.stop = true;
        return probe.samples;
    });
    await test
        .info()
        .attach('stack-in frames', { body: JSON.stringify(samples, null, 1), contentType: 'application/json' });
    expect(
        samples.filter(s => s.progress > 0 && s.progress < 1),
        'the probe saw no row while it was opening'
    ).not.toEqual([]);

    const offTrack = samples.filter(s => Math.abs(s.box - s.progress * s.natural) > 1.5);
    expect(offTrack, 'a row was not its eased share of its content as it is now: it will be cut or snap').toEqual([]);
    const widened = samples.filter(s => s.overflowX > 1);
    expect(widened, 'an opening row was wider than the list').toEqual([]);

    for (const line of LINES.filter(l => !l.startsWith('`'))) {
        await expect(page.getByText(line, { exact: true })).toBeVisible();
    }
    // eslint-disable-next-line no-restricted-syntax -- checks the inline code markup itself
    await expect(page.locator('code', { hasText: 'aVeryLongIdentifierThatDoesNotWrap' })).toBeVisible();
});

import { describe, expect, it } from 'vitest';

import type { KnownBlock } from './blockKit';
import { WEBHOOK_BLOCKS_ERROR_REPORT } from './sampleWebhookBlocks';
import { blockKitBuilderUrl, isBlockKitBuilderUrl, isWebUrl, takeSourceLink } from './sourceLink';
import { toBlocks } from './blockKit';

const header: KnownBlock = { type: 'header', text: { type: 'plain_text', text: '503' } };
const context = (...texts: string[]): KnownBlock => ({
    type: 'context',
    elements: texts.map(text => ({ type: 'mrkdwn' as const, text })),
});

describe('takeSourceLink', () => {
    describe('from the context line (a message stored before source$)', () => {
        it("takes the server's source link off the context line of the server's own error card", () => {
            const { blocks, sourceUrl } = takeSourceLink(toBlocks([...WEBHOOK_BLOCKS_ERROR_REPORT]));

            expect(sourceUrl).toBe('https://example.com/reports/2026-09-07/report.json');
            const last = blocks[blocks.length - 1];
            expect(last).toEqual(context('hello-alarm', 'example-api/production#1.0.0'));
        });

        it('drops a context line the link was the only thing on', () => {
            const { blocks, sourceUrl } = takeSourceLink([header, context('<https://x.dev/r.json|원문 보기>')]);

            expect(sourceUrl).toBe('https://x.dev/r.json');
            expect(blocks).toEqual([header]);
        });

        it.each([
            ['no heading', [context('<https://x.dev/r.json|원문 보기>')]],
            [
                'a mrkdwn heading',
                [
                    { type: 'header', text: { type: 'mrkdwn', text: 'Deploy <https://x.dev/42|#42>' } },
                    context('<https://x.dev/r.json|원문 보기>'),
                ] as KnownBlock[],
            ],
        ])('takes it with %s', (_, input) => {
            const { blocks, sourceUrl } = takeSourceLink(input);
            expect(sourceUrl).toBe('https://x.dev/r.json');
            expect(blocks.some(block => block.type === 'context')).toBe(false);
        });

        it.each([
            ['a link with another label', '<https://x.dev|View Actions Run>'],
            ['a link that is not last on the line', '<https://x.dev/r.json|원문 보기> more'],
            ['a scheme the OS browser must not get', '<javascript:alert(1)|원문 보기>'],
        ])('leaves %s alone', (_, text) => {
            const input = [header, context(text)];
            expect(takeSourceLink(input)).toEqual({ blocks: input });
        });

        it('reads only the last context block, which is where the server appends it', () => {
            const input = [header, context('<https://x.dev/r.json|원문 보기>'), context('by someone')];
            expect(takeSourceLink(input)).toEqual({ blocks: input });
        });
    });

    describe('from source$.url', () => {
        it('reads the field first and still takes the line, so the link shows once', () => {
            const { blocks, sourceUrl } = takeSourceLink(
                [header, context('footer', '<https://x.dev/r.json|원문 보기>')],
                {
                    url: 'https://x.dev/r.json',
                }
            );
            expect(sourceUrl).toBe('https://x.dev/r.json');
            expect(blocks).toEqual([header, context('footer')]);
        });

        it('wins over a line that names another address', () => {
            const { blocks, sourceUrl } = takeSourceLink([header, context('<https://old.dev/r.json|원문 보기>')], {
                url: ' https://new.dev/r.json ',
            });
            expect(sourceUrl).toBe('https://new.dev/r.json');
            expect(blocks).toEqual([header]);
        });

        it('takes a line whose own address is unusable once the field gives a good one', () => {
            const { blocks, sourceUrl } = takeSourceLink([header, context('<javascript:alert(1)|원문 보기>')], {
                url: 'https://x.dev/r.json',
            });
            expect(sourceUrl).toBe('https://x.dev/r.json');
            expect(blocks).toEqual([header]);
        });

        it('gives the link even when the card carries no line for it', () => {
            expect(takeSourceLink([header], { url: 'http://x.dev/r' })).toEqual({
                blocks: [header],
                sourceUrl: 'http://x.dev/r',
            });
        });

        it.each([
            ['javascript:', 'javascript:alert(1)'],
            ['data:', 'data:text/html,<b>x</b>'],
            ['a relative path', 'reports/r.json'],
            ['a number', 42],
        ])('falls back to the line when the field is %s', (_, url) => {
            const { sourceUrl } = takeSourceLink([header, context('<https://x.dev/r.json|원문 보기>')], { url });
            expect(sourceUrl).toBe('https://x.dev/r.json');
        });

        it.each([null, undefined, {}])('reads only the line when source$ is %j', source => {
            const { sourceUrl } = takeSourceLink([header, context('<https://x.dev/r.json|원문 보기>')], source);
            expect(sourceUrl).toBe('https://x.dev/r.json');
        });

        it('gives nothing when neither has a web address', () => {
            const input = [header, context('footer')];
            expect(takeSourceLink(input, { url: 'ftp://x.dev' })).toEqual({ blocks: input });
        });
    });
});

describe('isWebUrl', () => {
    it.each([
        ['https://x.dev', true],
        [' http://x.dev/a ', true],
        ['javascript:alert(1)', false],
        ['mailto:a@x.dev', false],
        ['', false],
        [undefined, false],
        [7, false],
    ])('%j → %s', (url, expected) => {
        expect(isWebUrl(url)).toBe(expected);
    });
});

describe('isBlockKitBuilderUrl', () => {
    it.each([
        ['https://block-kit.chatic.io/?template=lemoment.daily#card=eyJ0aXRsZSI6IngifQ', true],
        ['  https://block-kit.chatic.io/?template=x#card=e30  ', true],
        ['https://block-kit.chatic.io/', false],
        ['https://block-kit.chatic.io/?template=x', false],
        ['https://block-kit.chatic.io/?template=x#card=', false],
        ['https://block-kit.chatic.io/?template=%20#card=e30', false],
        ['http://block-kit.chatic.io/?template=x#card=e30', false],
        ['https://block-kit.chatic.io.evil.dev/?template=x#card=e30', false],
        ['https://example.com/?template=x#card=e30', false],
        ['javascript:alert(1)', false],
        [undefined, false],
    ])('%j → %s', (url, expected) => {
        expect(isBlockKitBuilderUrl(url)).toBe(expected);
    });
});

const readCard = (url: string) => {
    const { searchParams, hash } = new URL(url);
    const encoded = new URLSearchParams(hash.slice(1)).get('card') ?? '';
    const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    return { template: searchParams.get('template'), card: JSON.parse(new TextDecoder().decode(bytes)) };
};

describe('blockKitBuilderUrl', () => {
    const deploy = toBlocks([
        { type: 'header', text: { type: 'plain_text', text: '🟢 example-api deploy finished' } },
        { type: 'section', text: { type: 'mrkdwn', text: '• Web dev server `v1.2.0`' } },
        {
            type: 'section',
            fields: [
                { type: 'mrkdwn', text: '*Time*\n2026-01-01 09:00:00' },
                { type: 'plain_text', text: '*Commit*\nabc1234' },
            ],
        },
        { type: 'divider' },
        {
            type: 'context',
            elements: [
                { type: 'mrkdwn', text: 'example-api' },
                { type: 'mrkdwn', text: 'run #42' },
            ],
        },
    ]);

    it('opens the builder on the card the server drew, in the fields the builder reads', () => {
        const url = blockKitBuilderUrl(deploy, { key: 'deploy', color: 'good' });

        expect(isBlockKitBuilderUrl(url)).toBe(true);
        expect(readCard(url ?? '')).toEqual({
            template: 'deploy',
            card: {
                title: '🟢 example-api deploy finished',
                text: '• Web dev server `v1.2.0`',
                fields: [{ title: 'Time', value: '2026-01-01 09:00:00' }, { value: '*Commit*\nabc1234' }],
                footer: 'example-api run #42',
                channel: 'deploy',
                color: 'good',
            },
        });
    });

    it('names the builder page "webhook" when the card has no channel', () => {
        expect(readCard(blockKitBuilderUrl(deploy) ?? '').template).toBe('webhook');
    });

    it('writes every key the builder reads from #card, and no other', () => {
        const { card } = readCard(blockKitBuilderUrl(deploy, { key: 'deploy', color: 'good' }) ?? '');
        expect(Object.keys(card).sort()).toEqual(['channel', 'color', 'fields', 'footer', 'text', 'title']);
    });

    it('gives nothing when the card is too long for an address the OS opens', () => {
        const long = toBlocks([{ type: 'section', text: { type: 'mrkdwn', text: 'x'.repeat(3000) } }]);
        expect(blockKitBuilderUrl(long)).toBeUndefined();
    });

    it('gives nothing for a card with neither a heading nor body text, which the builder would not open', () => {
        expect(blockKitBuilderUrl([context('lemon-production')])).toBeUndefined();
    });
});

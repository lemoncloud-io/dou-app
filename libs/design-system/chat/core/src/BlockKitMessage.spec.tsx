import { describe, expect, it, vi } from 'vitest';

import { fireEvent, render, screen } from '@testing-library/react';

import type { BlockTextObject, KnownBlock } from './blockKit';
import { blocksToPlainText } from './blocksToPlainText';
import { BlockKitMessage } from './BlockKitMessage';
import { resolveCardAccent, type CardAccent } from './cardAccent';

const draw = (blocks: KnownBlock[], raw = '{"blocks":[]}') => render(<BlockKitMessage blocks={blocks} raw={raw} />);

describe('BlockKitMessage', () => {
    it('draws a header at its heading level', () => {
        draw([{ type: 'header', text: { type: 'plain_text', text: 'Error report' }, level: 2 }]);
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Error report');
    });

    it('defaults a header with no level to h1', () => {
        draw([{ type: 'header', text: { type: 'plain_text', text: 'Report' } }]);
        expect(screen.getByRole('heading', { level: 1 })).toBeDefined();
    });

    it('draws a divider as a separator', () => {
        draw([{ type: 'divider' }]);
        expect(screen.getByRole('separator')).toBeDefined();
    });

    it('reads Slack marks, not the composer dialect', () => {
        draw([{ type: 'section', text: { type: 'mrkdwn', text: '*403* and _denied_' } }]);
        expect(screen.getByText('403').tagName).toBe('STRONG');
        expect(screen.getByText('denied').tagName).toBe('EM');
    });

    it('leaves the composer dialect literal', () => {
        draw([{ type: 'section', text: { type: 'mrkdwn', text: '**not bold**' } }]);
        expect(screen.queryByText('not bold')).toBeNull();
    });

    it('decodes an escape that sits right in front of a mark', () => {
        draw([{ type: 'section', text: { type: 'mrkdwn', text: 'Tom &amp;*Jerry*' } }]);
        expect(screen.getByText('Tom &')).toBeDefined();
        expect(screen.getByText('Jerry').tagName).toBe('STRONG');
    });

    it('renders plain_text literally', () => {
        draw([{ type: 'section', text: { type: 'plain_text', text: '*not a mark*' } }]);
        expect(screen.getByText('*not a mark*')).toBeDefined();
    });

    it('links a labelled url and hides its target from the label', () => {
        draw([{ type: 'section', text: { type: 'mrkdwn', text: '<https://x.dev|the docs>' } }]);
        const link = screen.getByRole('link', { name: 'the docs' });
        expect(link.getAttribute('href')).toBe('https://x.dev');
    });

    it('hands a pressed link to the caller instead of following it', () => {
        const onLinkClick = vi.fn();
        render(
            <BlockKitMessage
                blocks={[{ type: 'section', text: { type: 'mrkdwn', text: '<https://x.dev|the docs>' } }]}
                raw=""
                onLinkClick={onLinkClick}
            />
        );
        const followed = fireEvent.click(screen.getByRole('link', { name: 'the docs' }));
        expect(followed).toBe(false);
        expect(onLinkClick).toHaveBeenCalledWith('https://x.dev');
    });

    it('leaves the anchor default alone when the caller has no handler', () => {
        draw([{ type: 'section', text: { type: 'mrkdwn', text: '<https://x.dev>' } }]);
        expect(fireEvent.click(screen.getByRole('link', { name: 'https://x.dev' }))).toBe(true);
    });

    it('draws a section with fields', () => {
        draw([
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: 'High' },
                    { type: 'plain_text', text: 'Silly' },
                ],
            },
        ]);
        expect(screen.getByText('High')).toBeDefined();
        expect(screen.getByText('Silly')).toBeDefined();
    });

    it('preserves the line breaks Slack puts inside a text object', () => {
        const { container } = draw([
            { type: 'section', fields: [{ type: 'mrkdwn', text: 'chatic-sockets-api\nap-northeast-2' }] },
        ]);
        const field = screen.getByText(/chatic-sockets-api/).closest('.whitespace-pre-wrap');
        expect(field).toBeTruthy();
        expect(container.textContent).toContain('\n');
    });

    it('draws a field written as a bold first line as a caption over its value', () => {
        const { container } = draw([
            {
                type: 'section',
                fields: [{ type: 'mrkdwn', text: '*Commit*\n<https://x.dev/c/7b186ab|7b186ab> by octocat' }],
            },
        ]);
        expect(screen.getByText('Commit').tagName).toBe('SPAN');
        expect(container.querySelector('strong')).toBeNull();
        expect(screen.getByRole('link', { name: '7b186ab' }).getAttribute('href')).toBe('https://x.dev/c/7b186ab');
        expect(screen.getByText('Commit').parentElement?.textContent).toBe('Commit7b186ab by octocat');
    });

    it('keeps a bold run that is not a label line as bold', () => {
        draw([{ type: 'section', fields: [{ type: 'mrkdwn', text: '*Commit* 7b186ab' }] }]);
        expect(screen.getByText('Commit').tagName).toBe('STRONG');
    });

    it('does not read a plain_text field as a label and value', () => {
        draw([{ type: 'section', fields: [{ type: 'plain_text', text: '*Commit*\n7b186ab' }] }]);
        expect(screen.getByText(/\*Commit\*/)).toBeDefined();
    });

    it('separates context elements the same way the flattener does', () => {
        const elements: BlockTextObject[] = [
            { type: 'mrkdwn', text: '*Owner:* platform' },
            { type: 'mrkdwn', text: '· severity S1' },
        ];
        const { container } = draw([{ type: 'context', elements }]);
        expect(container.textContent).toContain('platform · severity');
        expect(blocksToPlainText([{ type: 'context', elements }])).toBe('Owner: platform · severity S1');
    });

    describe('source link', () => {
        const blocks: KnownBlock[] = [
            { type: 'section', text: { type: 'mrkdwn', text: 'lead' } },
            { type: 'header', text: { type: 'plain_text', text: '503 Service Unavailable' } },
            { type: 'header', text: { type: 'plain_text', text: 'Second' }, level: 2 },
        ];
        const report = 'https://example.com/reports/report.json';

        it("draws a labelled link as the card's last line, and leaves the heading plain text", () => {
            const { container } = render(
                <BlockKitMessage blocks={blocks} raw="" sourceUrl={report} labels={{ openSource: '원문 보기' }} />
            );
            const link = screen.getByRole('link', { name: '원문 보기' });
            expect(link.getAttribute('href')).toBe(report);
            expect(screen.getByRole('heading', { name: '503 Service Unavailable' }).closest('a')).toBeNull();
            expect(link.previousElementSibling).toBe(screen.getByRole('heading', { name: 'Second' }));
            expect(link.nextElementSibling).toBeNull();
            expect(container.querySelectorAll('a')).toHaveLength(1);
        });

        it('is last with no heading too', () => {
            render(<BlockKitMessage blocks={[blocks[0]]} raw="" sourceUrl={report} />);
            const link = screen.getByRole('link', { name: 'View source' });
            expect(link.previousElementSibling?.textContent).toBe('lead');
            expect(link.nextElementSibling).toBeNull();
        });

        it("comes after a mrkdwn heading's own links", () => {
            const mrkdwnHeader: KnownBlock = {
                type: 'header',
                text: { type: 'mrkdwn', text: 'Deploy <https://x.dev|#42>' },
            };
            render(<BlockKitMessage blocks={[mrkdwnHeader]} raw="" sourceUrl={report} />);
            expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual([
                'https://x.dev',
                report,
            ]);
        });

        it('draws the message text with the link when no block is left to draw', () => {
            const unknown: KnownBlock[] = [{ type: 'unknown', raw: '{"type":"actions"}' } as KnownBlock];
            for (const remaining of [[], unknown]) {
                const { unmount } = render(<BlockKitMessage blocks={remaining} raw="deploy done" sourceUrl={report} />);
                expect(screen.getByText('deploy done')).toBeDefined();
                expect(screen.getByRole('link', { name: 'View source' }).getAttribute('href')).toBe(report);
                expect(screen.queryByText(/unsupported block/)).toBeNull();
                unmount();
            }
        });

        it('hands the press to the caller instead of following it', () => {
            const onLinkClick = vi.fn();
            render(<BlockKitMessage blocks={blocks} raw="" sourceUrl={report} onLinkClick={onLinkClick} />);
            const notPrevented = fireEvent.click(screen.getByRole('link', { name: 'View source' }));
            expect(onLinkClick).toHaveBeenCalledWith(report);
            expect(notPrevented).toBe(false);
        });

        it('adds a builder line under the source link when the caller gives a builder address', () => {
            const builder = 'https://block-kit.chatic.io/?template=webhook#card=eyJ0aXRsZSI6IngifQ';
            render(
                <BlockKitMessage
                    blocks={blocks}
                    raw=""
                    sourceUrl={report}
                    builderUrl={builder}
                    labels={{ openBuilder: '빌더에서 열기', builderHint: '블록킷 빌더에서 이 카드를 볼 수 있어요.' }}
                />
            );
            expect(screen.getByRole('link', { name: 'View source' }).getAttribute('href')).toBe(report);
            expect(screen.getByRole('link', { name: '빌더에서 열기' }).getAttribute('href')).toBe(builder);
        });

        it('draws the builder line alone when the card has no source link', () => {
            const builder = 'https://block-kit.chatic.io/?template=webhook#card=eyJ0aXRsZSI6IngifQ';
            render(<BlockKitMessage blocks={blocks} raw="" builderUrl={builder} />);
            expect(screen.queryByRole('link', { name: 'View source' })).toBeNull();
            expect(screen.getByRole('link', { name: 'Open in builder' }).getAttribute('href')).toBe(builder);
        });

        it('draws one builder line when the source already is the builder', () => {
            const builder = 'https://block-kit.chatic.io/?template=lemoment.daily#card=eyJ0aXRsZSI6IngifQ';
            render(
                <BlockKitMessage
                    blocks={blocks}
                    raw=""
                    sourceUrl={builder}
                    builderUrl="https://block-kit.chatic.io/?template=webhook#card=e30"
                />
            );
            expect(screen.getAllByRole('link', { name: 'Open in builder' })).toHaveLength(1);
            expect(screen.getByRole('link', { name: 'Open in builder' }).getAttribute('href')).toBe(builder);
        });

        it('turns a Block Kit Builder link into a builder line under the card', () => {
            const builder = 'https://block-kit.chatic.io/?template=lemoment.daily#card=eyJ0aXRsZSI6IngifQ';
            const onLinkClick = vi.fn();
            render(
                <BlockKitMessage
                    blocks={blocks}
                    raw=""
                    sourceUrl={builder}
                    onLinkClick={onLinkClick}
                    labels={{ openBuilder: '빌더에서 열기', builderHint: '블록킷 빌더에서 이 카드를 볼 수 있어요.' }}
                />
            );
            const link = screen.getByRole('link', { name: '빌더에서 열기' });
            expect(link.getAttribute('href')).toBe(builder);
            expect(link.parentElement?.textContent).toBe('블록킷 빌더에서 이 카드를 볼 수 있어요. 빌더에서 열기');
            expect(link.parentElement?.nextElementSibling).toBeNull();
            expect(screen.queryByRole('link', { name: 'View source' })).toBeNull();
            fireEvent.click(link);
            expect(onLinkClick).toHaveBeenCalledWith(builder);
        });

        it.each(['javascript:alert(1)', 'data:text/html,x', 'reports/report.json', '  '])(
            'draws no link for %j',
            sourceUrl => {
                render(<BlockKitMessage blocks={blocks} raw="" sourceUrl={sourceUrl} />);
                expect(screen.queryByRole('link')).toBeNull();
            }
        );
    });

    describe('type badge', () => {
        const card: KnownBlock[] = [{ type: 'header', text: { type: 'plain_text', text: 'Title' } }];
        const badgeOf = (container: HTMLElement) => container.querySelector('.rounded-full');

        it("draws the channel name in capitals over the title, as the card's first line", () => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" source={{ key: 'attendance' }} />);
            const badge = badgeOf(container);
            expect(badge?.textContent).toBe('attendance');
            expect(badge?.className).toContain('uppercase');
            expect(container.firstElementChild?.firstElementChild).toBe(badge);
        });

        it('is still the first line when the card has no title', () => {
            const section: KnownBlock = { type: 'section', text: { type: 'mrkdwn', text: 'body' } };
            const { container } = render(<BlockKitMessage blocks={[section]} raw="" source={{ key: 'error' }} />);
            expect(container.firstElementChild?.firstElementChild?.textContent).toBe('error');
        });

        it.each([
            ['ci-deploy', 'ci deploy'],
            ['nightly_build', 'nightly build'],
            ['a--b__c', 'a b c'],
            ['  Chatic  ', 'Chatic'],
        ])('reads %j as %j', (key, text) => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" source={{ key }} />);
            expect(badgeOf(container)?.textContent).toBe(text);
        });

        it.each([
            ['no source', undefined],
            ['a hidden message (source$: null)', null],
            ['no key', { color: 'danger' }],
            ['an empty key', { key: '   ' }],
            ['a key that is not text', { key: 42 }],
        ])('draws no badge for %s', (_, source) => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" source={source} />);
            expect(badgeOf(container)).toBeNull();
        });

        it.each(['*bold* <https://x.dev|link>', '<img src=x onerror=alert(1)>'])('prints %j as text', key => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" source={{ key }} />);
            const badge = badgeOf(container) as HTMLElement;
            expect(badge.textContent).toBe(key);
            expect(badge.querySelector('a, img, strong, b')).toBeNull();
        });

        it('keeps a long name on one line and cuts it there', () => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" source={{ key: 'x'.repeat(300) }} />);
            expect(badgeOf(container)?.querySelector('.truncate')).not.toBeNull();
        });

        it('is the grey badge when the colour is neutral, and the accent when it is not', () => {
            const neutral = render(<BlockKitMessage blocks={card} raw="" source={{ key: 'a', color: 'purple' }} />);
            expect(badgeOf(neutral.container)?.className).toContain('bg-bk-well');
            neutral.unmount();
            const accented = render(<BlockKitMessage blocks={card} raw="" source={{ key: 'a', color: 'danger' }} />);
            expect(badgeOf(accented.container)?.className).toContain('bg-[var(--block-kit-badge-bg)]');
        });
    });

    describe('accent', () => {
        const card: KnownBlock[] = [
            { type: 'header', text: { type: 'plain_text', text: 'Title' } },
            { type: 'section', text: { type: 'mrkdwn', text: 'see <https://x.dev/run|the run>' } },
        ];
        const rootOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;

        it('sets the computed link colour for both themes on the card, which its links read', () => {
            const { container } = render(
                <BlockKitMessage blocks={card} raw="" source={{ color: 'good' }} sourceUrl="https://x.dev/r" />
            );
            const root = rootOf(container);
            const accent = resolveCardAccent('good') as CardAccent;
            expect(root.style.getPropertyValue('--block-kit-link-light')).toBe(accent.light.link);
            expect(root.style.getPropertyValue('--block-kit-link-dark')).toBe(accent.dark.link);
            for (const link of screen.getAllByRole('link')) {
                expect(link.className).toContain('var(--block-kit-link,hsl(var(--bk-link)))');
            }
        });

        it('sets nothing when there is no colour, so links keep the app link colour', () => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" />);
            expect(rootOf(container).getAttribute('style')).toBeNull();
        });

        it.each(['red; background: url(https://x.dev/t)', 'expression(alert(1))', '#ff0000;color:red'])(
            'writes no part of %j into the card',
            color => {
                const { container } = render(<BlockKitMessage blocks={card} raw="" source={{ color }} />);
                expect(container.innerHTML).not.toContain('url(');
                expect(container.innerHTML).not.toContain('expression');
                expect(rootOf(container).getAttribute('style')).toBeNull();
            }
        );

        it('writes only #RRGGBB values for a colour it accepts', () => {
            const { container } = render(<BlockKitMessage blocks={card} raw="" source={{ color: ' Danger ' }} />);
            const style = rootOf(container).getAttribute('style') ?? '';
            const values = [...style.matchAll(/--block-kit-[a-z-]+:\s*([^;]+)/g)].map(m => m[1].trim());
            expect(values).toHaveLength(6);
            for (const value of values) expect(value).toMatch(/^#[0-9A-F]{6}$/);
            expect(style).not.toContain('Danger');
        });
    });

    describe('scale', () => {
        const card: KnownBlock[] = [
            { type: 'header', text: { type: 'plain_text', text: 'Title' } },
            { type: 'section', text: { type: 'mrkdwn', text: 'Body' } },
            { type: 'context', elements: [{ type: 'mrkdwn', text: 'Footer' }] },
        ];
        const sizeOf = (text: string) =>
            (screen.getByText(text).closest('[class*="rem]"]')?.className ?? '').match(/text-\[[\d.]+rem\]/)?.[0];

        it('draws the phone card by default, at the sizes apps/web shipped', () => {
            draw(card);
            expect([sizeOf('Title'), sizeOf('Body'), sizeOf('Footer')]).toEqual([
                'text-[1rem]',
                'text-[0.875rem]',
                'text-[0.875rem]',
            ]);
        });

        it('draws the desktop card a step larger, keeping the context line at the phone size', () => {
            render(<BlockKitMessage blocks={card} raw="" scale="desktop" />);
            expect([sizeOf('Title'), sizeOf('Body'), sizeOf('Footer')]).toEqual([
                'text-[1.125rem]',
                'text-[1rem]',
                'text-[0.875rem]',
            ]);
        });
    });

    it('names the block type it could not draw, so the JSON does not read as content', () => {
        draw([{ type: 'unknown', raw: '{"type":"actions"}' }, { type: 'divider' }]);
        expect(screen.getByText(/unsupported block · actions/)).toBeDefined();
    });

    it('shows the source of a block it cannot draw, beside the ones it can', () => {
        draw([
            { type: 'section', text: { type: 'mrkdwn', text: 'drawn' } },
            { type: 'unknown', raw: '{"type":"actions"}' },
        ]);
        expect(screen.getByText('drawn')).toBeDefined();
        expect(screen.getByText('{"type":"actions"}')).toBeDefined();
    });

    it('falls back to the whole original message when nothing is drawable', () => {
        draw([{ type: 'unknown', raw: '{"type":"actions"}' }], 'the original text');
        expect(screen.queryByText('{"type":"actions"}')).toBeNull();
        expect(screen.getByText('the original text')).toBeDefined();
    });

    it('draws the fallback body with the renderer the caller supplied', () => {
        render(
            <BlockKitMessage
                blocks={[{ type: 'unknown', raw: '{"type":"actions"}' }]}
                raw="the original **text**"
                renderFallback={raw => <strong>{raw}</strong>}
            />
        );
        expect(screen.getByText('the original **text**').tagName).toBe('STRONG');
    });
});

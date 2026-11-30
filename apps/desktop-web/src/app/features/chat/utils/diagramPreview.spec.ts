import { describe, expect, it, vi } from 'vitest';

import {
    DIAGRAM_PREVIEW_MAX_COUNT,
    DIAGRAM_PREVIEW_MAX_SOURCE,
    type DiagramRenderer,
    dedent,
    drawPreviewDiagrams,
} from './diagramPreview';
import { htmlPreviewDocument } from './filePreview';

const svg = (label: string) => `<svg xmlns="http://www.w3.org/2000/svg" aria-label="${label}"><g></g></svg>`;
const parsed = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

const renderer = (render: (source: string) => Promise<string>) => {
    const dispose = vi.fn();
    const made: DiagramRenderer = { render: vi.fn(render), dispose };
    return { made, open: vi.fn(async () => made), dispose };
};

describe('drawPreviewDiagrams', () => {
    it('leaves a page without a diagram as it is, and opens no renderer', async () => {
        const { open } = renderer(async () => svg('x'));
        const page = '<!doctype html><p>mermaid is a word here</p>';
        await expect(drawPreviewDiagrams(page, { open })).resolves.toBe(page);
        expect(open).not.toHaveBeenCalled();
    });

    it('draws a diagram block in place, from its source with line breaks and entities as the author wrote them', async () => {
        const { made, open, dispose } = renderer(async () => svg('drawn'));
        const doc = await drawPreviewDiagrams(
            '<!DOCTYPE html><h2>구조</h2><pre class="mermaid">\nflowchart LR\n  a[dou-mcp<br/>Rust] -- "&lt;profile&gt;" --> b\n</pre><p>after</p>',
            { open }
        );
        expect(made.render).toHaveBeenCalledWith('flowchart LR\n  a[dou-mcp<br/>Rust] -- "<profile>" --> b');
        expect(doc.startsWith('<!DOCTYPE html>')).toBe(true);
        const page = parsed(doc);
        expect(page.querySelector('pre')).toBeNull();
        expect(page.querySelector('div.mermaid svg')?.getAttribute('aria-label')).toBe('drawn');
        expect(page.querySelector('h2')?.nextElementSibling?.className).toBe('mermaid');
        expect(dispose).toHaveBeenCalledTimes(1);
    });

    it('reads an indented source the way Mermaid does, so front matter is still found', async () => {
        const { made, open } = renderer(async () => svg('x'));
        await drawPreviewDiagrams(
            '<div class="mermaid">\n        ---\n        title: T\n        ---\n        graph TD\n          a --> b\n    </div>',
            { open }
        );
        expect(made.render).toHaveBeenCalledWith('---\ntitle: T\n---\ngraph TD\n  a --> b');
        expect(dedent('  a\n\n    b')).toBe('a\n\n  b');
        expect(dedent('\ta[x\ty]\n\t\tb')).toBe('a[x\ty]\n    b');
    });

    it('draws a fenced code block once, replacing its whole pre, also when the pre is a block itself', async () => {
        const { made, open } = renderer(async () => svg('fenced'));
        const doc = await drawPreviewDiagrams(
            '<pre><code class="language-mermaid">graph TD; a--&gt;b</code></pre><pre class="mermaid"><code class="language-mermaid">graph TD; c</code></pre>',
            { open }
        );
        const page = parsed(doc);
        expect(page.querySelector('pre, code')).toBeNull();
        expect(page.querySelectorAll('div.mermaid svg')).toHaveLength(2);
        expect(made.render).toHaveBeenCalledTimes(2);
    });

    it('leaves a diagram a saved page already drew alone', async () => {
        const { open } = renderer(async () => svg('x'));
        const page = '<div class="mermaid" data-processed="true"><svg></svg></div>';
        await expect(drawPreviewDiagrams(page, { open })).resolves.toBe(page);
        expect(open).not.toHaveBeenCalled();
    });

    it('keeps the source of a diagram that does not draw, and draws the others', async () => {
        const { open } = renderer(async source => {
            if (source.startsWith('bad')) throw new Error('Parse error');
            return svg(source);
        });
        const doc = await drawPreviewDiagrams(
            '<div class="mermaid">bad diagram</div><div class="mermaid">graph TD; a</div>',
            { open }
        );
        const page = parsed(doc);
        expect(page.querySelector('div.mermaid:not([data-processed])')?.textContent).toBe('bad diagram');
        expect(page.querySelectorAll('div.mermaid svg')).toHaveLength(1);
    });

    it('shows the page with its sources when the renderer cannot open', async () => {
        const page = '<pre class="mermaid">graph TD; a</pre>';
        await expect(drawPreviewDiagrams(page, { open: () => Promise.reject(new Error('blocked')) })).resolves.toBe(
            page
        );
    });

    it('draws diagrams one at a time, in page order', async () => {
        const order: string[] = [];
        let running = 0;
        const { open } = renderer(async source => {
            running += 1;
            expect(running).toBe(1);
            await new Promise(resolve => setTimeout(resolve, 1));
            order.push(source);
            running -= 1;
            return svg(source);
        });
        await drawPreviewDiagrams('<pre class="mermaid">one</pre><pre class="mermaid">two</pre>', { open });
        expect(order).toEqual(['one', 'two']);
    });

    it('stops drawing and closes the renderer once the viewer is closed', async () => {
        const controller = new AbortController();
        const { made, open, dispose } = renderer(async source => {
            controller.abort();
            return svg(source);
        });
        await drawPreviewDiagrams('<pre class="mermaid">one</pre><pre class="mermaid">two</pre>', {
            open,
            signal: controller.signal,
        });
        expect(made.render).toHaveBeenCalledTimes(1);
        expect(dispose).toHaveBeenCalled();
    });

    it('skips an empty or oversized source and stops at the diagram cap', async () => {
        const { made, open } = renderer(async () => svg('x'));
        const many = Array.from(
            { length: DIAGRAM_PREVIEW_MAX_COUNT + 5 },
            (_, i) => `<pre class="mermaid">g${i}</pre>`
        );
        await drawPreviewDiagrams(
            `<pre class="mermaid">  </pre><pre class="mermaid">${'x'.repeat(DIAGRAM_PREVIEW_MAX_SOURCE + 1)}</pre>${many.join('')}`,
            { open }
        );
        expect(made.render).toHaveBeenCalledTimes(DIAGRAM_PREVIEW_MAX_COUNT);
    });

    it('collects the blocks of a page holding thousands of them in one pass', async () => {
        const { made, open } = renderer(async () => svg('x'));
        const count = 2_000;
        const page = '<div class="mermaid"></div>'.repeat(count) + '<pre class="mermaid">graph TD; a</pre>';
        const contains = vi.spyOn(Node.prototype, 'contains');
        await drawPreviewDiagrams(page, { open });
        expect(contains.mock.calls.length).toBeLessThanOrEqual(count + 1);
        contains.mockRestore();
        expect(made.render).toHaveBeenCalledTimes(1);
    });

    it('keeps the preview policy first in the head of a page with drawn diagrams', async () => {
        const { open } = renderer(async () => svg('x'));
        const doc = htmlPreviewDocument(
            await drawPreviewDiagrams(
                '<!doctype html><head><title>t</title></head><pre class="mermaid">graph TD; a</pre>',
                {
                    open,
                }
            )
        );
        expect(parsed(doc).head.firstElementChild?.getAttribute('http-equiv')).toBe('Content-Security-Policy');
    });
});

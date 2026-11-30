import { parseHtmlPage, writeHtmlPage } from './filePreview';

export interface DiagramRenderer {
    render(source: string): Promise<string>;
    dispose(): void;
}

export const DIAGRAM_PREVIEW_MAX_COUNT = 50;

export const DIAGRAM_PREVIEW_MAX_SOURCE = 50_000;

export const DIAGRAM_PREVIEW_MAX_TOTAL = 200_000;

const DIAGRAM_BLOCKS =
    'pre.mermaid:not([data-processed]), div.mermaid:not([data-processed]), pre > code.language-mermaid';

const sourceOf = (node: Node): string =>
    Array.from(node.childNodes)
        .map(child =>
            child.nodeName === 'BR' ? '<br/>' : child.nodeType === 1 ? sourceOf(child) : (child.textContent ?? '')
        )
        .join('');

export const dedent = (text: string): string => {
    const lines = text.split('\n').map(line => {
        const lead = /^[\t ]*/.exec(line)?.[0] ?? '';
        return lead.replace(/\t/g, '    ') + line.slice(lead.length);
    });
    const indents = lines.filter(line => line.trim()).map(line => line.length - line.trimStart().length);
    const cut = indents.length ? Math.min(...indents) : 0;
    return lines.map(line => line.slice(Math.min(cut, line.length - line.trimStart().length))).join('\n');
};

interface Block {
    target: Element;
    source: string;
}

const blocksOf = (page: Document): Block[] => {
    const blocks: Block[] = [];
    let outer: Element | undefined;
    let total = 0;
    for (const block of Array.from(page.querySelectorAll(DIAGRAM_BLOCKS))) {
        if (outer?.contains(block)) continue;
        outer = block;
        const source = dedent(sourceOf(block)).trim();
        if (!source || source.length > DIAGRAM_PREVIEW_MAX_SOURCE) continue;
        if (total + source.length > DIAGRAM_PREVIEW_MAX_TOTAL) break;
        total += source.length;
        blocks.push({ target: block.matches('code') && block.parentElement ? block.parentElement : block, source });
        if (blocks.length >= DIAGRAM_PREVIEW_MAX_COUNT) break;
    }
    return blocks;
};

const openDefaultRenderer = async (signal?: AbortSignal): Promise<DiagramRenderer> =>
    (await import('./mermaidFrame')).openMermaidFrame(signal);

export interface DrawDiagramsOptions {
    signal?: AbortSignal;
    open?: (signal?: AbortSignal) => Promise<DiagramRenderer>;
}

export const drawPreviewDiagrams = async (
    html: string,
    { signal, open = openDefaultRenderer }: DrawDiagramsOptions = {}
): Promise<string> => {
    if (!/mermaid/i.test(html)) return html;
    const page = parseHtmlPage(html);
    const blocks = blocksOf(page);
    if (blocks.length === 0 || signal?.aborted) return html;
    const renderer = await open(signal).catch(() => null);
    if (!renderer) return html;
    const stop = () => renderer.dispose();
    signal?.addEventListener('abort', stop, { once: true });
    let changed = false;
    try {
        for (const { target, source } of blocks) {
            if (signal?.aborted) break;
            const svg = await renderer.render(source).catch(() => null);
            if (!svg) continue;
            const figure = page.createElement('div');
            figure.className = 'mermaid';
            figure.setAttribute('data-processed', 'true');
            figure.innerHTML = svg;
            target.replaceWith(figure);
            changed = true;
        }
    } finally {
        signal?.removeEventListener('abort', stop);
        renderer.dispose();
    }
    return changed ? writeHtmlPage(page) : html;
};

export const SEARCH_KEYWORD_HIGHLIGHT = 'search-keyword';

interface HighlightRegistry {
    get(name: string): unknown;
    set(name: string, highlight: unknown): void;
    delete(name: string): boolean;
}

type HighlightConstructor = new (...ranges: Range[]) => unknown;

const registry = (): HighlightRegistry | undefined =>
    (globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined)?.highlights;

const highlightConstructor = (): HighlightConstructor | undefined =>
    (globalThis as unknown as { Highlight?: HighlightConstructor }).Highlight;

export const SEARCH_TEXT_SELECTOR = '[data-search-text]';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const rangesIn = (root: Node, pattern: RegExp): Range[] => {
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.nodeValue ?? '';
        pattern.lastIndex = 0;
        for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
            if (match[0].length === 0) break;
            try {
                const range = document.createRange();
                range.setStart(node, match.index);
                range.setEnd(node, match.index + match[0].length);
                ranges.push(range);
            } catch {
                break;
            }
        }
    }
    return ranges;
};

export const keywordRanges = (row: Element, keyword: string): Range[] => {
    const needle = keyword.trim();
    if (!needle) return [];
    const pattern = new RegExp(escapeRegExp(needle), 'giu');
    return Array.from(row.querySelectorAll(SEARCH_TEXT_SELECTOR)).flatMap(root => rangesIn(root, pattern));
};

export const markSearchKeyword = (row: Element, keyword: string): void => {
    const marks = registry();
    const Highlight = highlightConstructor();
    if (!marks || !Highlight) return;
    const ranges = keywordRanges(row, keyword);
    if (ranges.length === 0) {
        marks.delete(SEARCH_KEYWORD_HIGHLIGHT);
        return;
    }
    marks.set(SEARCH_KEYWORD_HIGHLIGHT, new Highlight(...ranges));
};

export const clearSearchKeyword = (): void => {
    registry()?.delete(SEARCH_KEYWORD_HIGHLIGHT);
};

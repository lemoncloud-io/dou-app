export type InlineToken =
    | { type: 'text'; value: string }
    | { type: 'url'; value: string; label?: string }
    | { type: 'code'; value: string }
    | { type: 'bold' | 'italic' | 'strike'; children: InlineToken[] };

export type ListKind = 'bullet' | 'number';

export interface ListItemToken {
    depth: number;
    kind: ListKind;
    marker: string;
    children: InlineToken[];
}

export type MessageToken =
    | InlineToken
    | { type: 'codeBlock'; value: string; lang?: string }
    | { type: 'quote'; children: InlineToken[] }
    | { type: 'list'; items: ListItemToken[] };

export const LIST_MAX_DEPTH = 2;
export const LIST_INDENT = '    ';
export const BULLET_LINE_PATTERN = /^([ \t]*)([-*])[ \t]/;
export const NUMBER_LINE_PATTERN = /^([ \t]*)(\d{1,3})\.[ \t]/;

export interface ListLine {
    depth: number;
    kind: ListKind;
    marker: string;
    text: string;
}

const indentColumns = (indent: string): number =>
    [...indent].reduce((columns, char) => columns + (char === '\t' ? 4 : 1), 0);

const matchListLine = (line: string): { columns: number; kind: ListKind; marker: string; text: string } | undefined => {
    const bullet = BULLET_LINE_PATTERN.exec(line);
    if (bullet) {
        const [whole, indent = '', marker = '-'] = bullet;
        return { columns: indentColumns(indent), kind: 'bullet', marker, text: line.slice(whole.length) };
    }
    const numbered = NUMBER_LINE_PATTERN.exec(line);
    if (numbered) {
        const [whole, indent = '', digits = '1'] = numbered;
        return { columns: indentColumns(indent), kind: 'number', marker: `${digits}.`, text: line.slice(whole.length) };
    }
    return undefined;
};

export type ListRun = { type: 'lines'; lines: string[] } | { type: 'list'; items: ListLine[] };

export const splitListRuns = (lines: readonly string[]): ListRun[] => {
    const runs: ListRun[] = [];
    let columns: number[] = [];
    for (const line of lines) {
        const current = runs[runs.length - 1];
        const match = matchListLine(line);
        const inList = current?.type === 'list';
        if (match && (inList || match.columns === 0)) {
            if (!inList) columns = [0];
            while (columns.length > 1 && match.columns < (columns[columns.length - 1] ?? 0)) columns.pop();
            if (match.columns > (columns[columns.length - 1] ?? 0) && columns.length <= LIST_MAX_DEPTH) {
                columns.push(match.columns);
            }
            const item = { depth: columns.length - 1, kind: match.kind, marker: match.marker, text: match.text };
            if (inList) current.items.push(item);
            else runs.push({ type: 'list', items: [item] });
        } else if (current?.type === 'lines') {
            current.lines.push(line);
        } else {
            runs.push({ type: 'lines', lines: [line] });
        }
    }
    return runs;
};

export const formatListLine = (item: Omit<ListLine, 'text'> & { text: string }): string =>
    `${LIST_INDENT.repeat(item.depth)}${item.marker} ${item.text}`;

export const normalizeListIndent = (text: string): string =>
    splitListRuns(text.split('\n'))
        .flatMap(run => (run.type === 'list' ? run.items.map(formatListLine) : run.lines))
        .join('\n');

export interface ListTree<T> {
    kind: ListKind;
    items: { marker: string; value: T; children: ListTree<T>[] }[];
}

export const nestListItems = <T>(
    items: readonly { depth: number; kind: ListKind; marker: string; value: T }[]
): ListTree<T>[] => {
    const roots: ListTree<T>[] = [];
    const open: ListTree<T>[] = [];
    for (const item of items) {
        open.length = Math.min(open.length, item.depth + 1);
        const parentItems = item.depth === 0 ? undefined : open[item.depth - 1]?.items;
        const siblings = item.depth === 0 ? roots : (parentItems?.[parentItems.length - 1]?.children ?? roots);
        let list = open[item.depth];
        if (!list || list.kind !== item.kind || siblings[siblings.length - 1] !== list) {
            list = { kind: item.kind, items: [] };
            siblings.push(list);
            open[item.depth] = list;
        }
        list.items.push({ marker: item.marker, value: item.value, children: [] });
    }
    return roots;
};

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;

const LABELLED_LINK_PATTERN = /\[([^[\]\n]+)\]\((https?:\/\/[^\s()/?#][^\s()]*)\)/g;

const TRAILING_PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?', "'", '"', '·', '…']);

const BRACKET_PAIRS = [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
] as const;

const FENCE = '```';
const LANG_PATTERN = /^[A-Za-z0-9_+#-]*$/;
const INLINE_CODE_PATTERN = /`([^`\n]+)`/g;
const QUOTE_LINE_PATTERN = /^>(?:\s(.*))?$/;

const INLINE_PATTERN = new RegExp(
    `${LABELLED_LINK_PATTERN.source}|\\*\\*((?:[^*\\n]|\\*[^*\\n]+\\*)+)\\*\\*|\\*((?:[^*\\n]|\\*\\*[^*\\n]+\\*\\*)+)\\*|~~([^~\\n]+)~~|(${URL_PATTERN.source})`,
    'g'
);

const trimTrailingNoise = (url: string): string => {
    const counts = new Map<string, number>();
    for (let index = 0; index < url.length; index += 1) {
        const char = url[index] as string;
        counts.set(char, (counts.get(char) ?? 0) + 1);
    }

    let end = url.length;
    const dropLast = () => {
        const char = url[end - 1] as string;
        counts.set(char, (counts.get(char) ?? 1) - 1);
        end -= 1;
    };

    let changed = true;
    while (changed) {
        changed = false;
        while (end > 0 && TRAILING_PUNCTUATION.has(url[end - 1] as string)) {
            dropLast();
            changed = true;
        }
        for (const [open, close] of BRACKET_PAIRS) {
            while (end > 0 && url[end - 1] === close && (counts.get(close) ?? 0) > (counts.get(open) ?? 0)) {
                dropLast();
                changed = true;
            }
        }
    }
    return url.slice(0, end);
};

const isLinkable = (url: string): boolean => /^https?:\/\/[^\s/?#]/i.test(url);

export interface TokenizeOptions {
    truncated?: boolean;
    closeDanglingFence?: boolean;
}

const splitFenceBody = (body: string): { lang?: string; value: string } => {
    const newline = body.indexOf('\n');
    if (newline === -1) return { value: body };

    const info = body.slice(0, newline).trim();
    if (!LANG_PATTERN.test(info)) return { value: body };
    return { lang: info || undefined, value: body.slice(newline + 1) };
};

const trimFenceEdges = (value: string): string => value.replace(/\n$/, '');

type Segment = { type: 'text'; value: string } | Extract<MessageToken, { type: 'codeBlock' }>;

const findClosingRun = (
    text: string,
    from: number,
    fenceLength: number
): { start: number; end: number } | undefined => {
    for (let start = text.indexOf('`', from); start !== -1; ) {
        let end = start;
        while (text[end] === '`') end += 1;
        if (end - start >= fenceLength) return { start, end };
        start = text.indexOf('`', end);
    }
    return undefined;
};

const splitFences = (text: string, closeDanglingFence: boolean): Segment[] => {
    const segments: Segment[] = [];
    let buffer = '';
    let index = 0;

    const flush = () => {
        if (buffer) segments.push({ type: 'text', value: buffer });
        buffer = '';
    };

    while (index < text.length) {
        if (!text.startsWith(FENCE, index)) {
            buffer += text[index];
            index += 1;
            continue;
        }

        let bodyStart = index;
        while (text[bodyStart] === '`') bodyStart += 1;
        const close = findClosingRun(text, bodyStart, bodyStart - index);

        const flushBeforeFence = () => {
            if (buffer.endsWith('\n')) buffer = buffer.slice(0, -1);
            flush();
        };

        if (!close) {
            if (!closeDanglingFence) {
                buffer += text.slice(index, bodyStart);
                index = bodyStart;
                continue;
            }
            const { lang, value } = splitFenceBody(text.slice(bodyStart));
            flushBeforeFence();
            segments.push({ type: 'codeBlock', value: trimFenceEdges(value), lang });
            return segments;
        }

        const { lang, value } = splitFenceBody(text.slice(bodyStart, close.start));
        flushBeforeFence();
        segments.push({ type: 'codeBlock', value: trimFenceEdges(value), lang });
        index = close.end;
        if (text[index] === '\n') index += 1;
    }

    flush();
    return segments;
};

const tokenizeMarks = (text: string, dropTrailingUrl: boolean, insideMark = false): InlineToken[] => {
    const tokens: InlineToken[] = [];
    let last = 0;

    const pushText = (end: number) => {
        if (end > last) tokens.push({ type: 'text', value: text.slice(last, end) });
    };

    for (const match of text.matchAll(INLINE_PATTERN)) {
        const [whole, label, labelUrl, bold, italic, strike, bareUrl] = match;

        if (insideMark && bold === undefined && italic === undefined && strike === undefined) continue;

        if (bareUrl !== undefined) {
            const url = trimTrailingNoise(bareUrl);
            const reachesEnd = match.index + whole.length === text.length;
            if (!isLinkable(url) || (dropTrailingUrl && reachesEnd)) continue;
            pushText(match.index);
            tokens.push({ type: 'url', value: url });
            last = match.index + url.length;
            continue;
        }

        pushText(match.index);
        if (label !== undefined && labelUrl !== undefined) {
            tokens.push({ type: 'url', value: labelUrl, label });
        } else if (bold !== undefined) {
            tokens.push({ type: 'bold', children: tokenizeMarks(bold, false, true) });
        } else if (italic !== undefined) {
            tokens.push({ type: 'italic', children: tokenizeMarks(italic, false, true) });
        } else if (strike !== undefined) {
            tokens.push({ type: 'strike', children: tokenizeMarks(strike, false, true) });
        }
        last = match.index + whole.length;
    }

    pushText(text.length);
    return tokens;
};

const tokenizeInline = (text: string, dropTrailingUrl: boolean): InlineToken[] => {
    const tokens: InlineToken[] = [];
    let last = 0;
    let match: RegExpExecArray | null;

    const pushText = (value: string, isFinal: boolean) => {
        if (value) tokens.push(...tokenizeMarks(value, dropTrailingUrl && isFinal));
    };

    INLINE_CODE_PATTERN.lastIndex = 0;
    while ((match = INLINE_CODE_PATTERN.exec(text)) !== null) {
        pushText(text.slice(last, match.index), false);
        tokens.push({ type: 'code', value: match[1] });
        last = match.index + match[0].length;
    }

    pushText(text.slice(last), true);
    return tokens;
};

type BlockGroup = { type: 'quote' | 'text'; lines: string[] } | { type: 'list'; items: ListLine[] };

const groupBlocks = (text: string): BlockGroup[] => {
    const groups: BlockGroup[] = [];
    let plain: string[] = [];
    const flushPlain = () => {
        for (const run of splitListRuns(plain)) {
            groups.push(run.type === 'list' ? run : { type: 'text', lines: run.lines });
        }
        plain = [];
    };
    for (const line of text.split('\n')) {
        const quoted = QUOTE_LINE_PATTERN.exec(line);
        if (!quoted) {
            plain.push(line);
            continue;
        }
        flushPlain();
        const current = groups[groups.length - 1];
        if (current?.type === 'quote') current.lines.push(quoted[1] ?? '');
        else groups.push({ type: 'quote', lines: [quoted[1] ?? ''] });
    }
    flushPlain();
    return groups;
};

const tokenizeBlocks = (text: string, dropTrailingUrl: boolean): MessageToken[] => {
    const groups = groupBlocks(text);
    return groups.flatMap((group, index): MessageToken[] => {
        const isFinal = dropTrailingUrl && index === groups.length - 1;
        if (group.type === 'list') {
            return [
                {
                    type: 'list',
                    items: group.items.map((item, at) => ({
                        depth: item.depth,
                        kind: item.kind,
                        marker: item.marker,
                        children: tokenizeInline(item.text, isFinal && at === group.items.length - 1),
                    })),
                },
            ];
        }
        const inline = tokenizeInline(group.lines.join('\n'), isFinal);
        return group.type === 'quote' ? [{ type: 'quote', children: inline }] : inline;
    });
};

export const tokenizeMessage = (text: string, options?: TokenizeOptions): MessageToken[] => {
    if (!text) return [];

    const dropTrailingUrl = options?.truncated === true;
    const segments = splitFences(text, dropTrailingUrl || options?.closeDanglingFence === true);

    return segments.flatMap((segment, index) => {
        if (segment.type === 'codeBlock') return [segment];
        const isFinal = index === segments.length - 1;
        return tokenizeBlocks(segment.value, dropTrailingUrl && isFinal);
    });
};

export const blockInlines = (token: MessageToken): InlineToken[] => {
    switch (token.type) {
        case 'codeBlock':
            return [];
        case 'quote':
            return token.children;
        case 'list':
            return token.items.flatMap(item => item.children);
        default:
            return [token];
    }
};

export const extractFirstUrl = (text: string, closeDanglingFence = false): string | undefined => {
    for (const token of tokenizeMessage(text, { closeDanglingFence })) {
        const url = blockInlines(token).find(child => child.type === 'url');
        if (url?.type === 'url') return url.value;
    }
    return undefined;
};

const firstNonEmptyLine = (value: string): string => value.split('\n').find(line => line.trim() !== '') ?? '';

const plainOf = (token: InlineToken): string => {
    switch (token.type) {
        case 'url':
            return token.label ?? token.value;
        case 'bold':
        case 'italic':
        case 'strike':
            return token.children.map(plainOf).join('');
        default:
            return token.value;
    }
};

const isBlock = (token: MessageToken | undefined): boolean =>
    token?.type === 'codeBlock' || token?.type === 'quote' || token?.type === 'list';

const plainOfList = (token: Extract<MessageToken, { type: 'list' }>): string =>
    token.items
        .map(item => `${'  '.repeat(item.depth)}${item.marker} ${item.children.map(plainOf).join('')}`)
        .join('\n');

const flatten = (text: string, codeBlock: (value: string) => string): string => {
    const tokens = tokenizeMessage(text);
    return tokens.reduce((plain, token, index) => {
        const piece =
            token.type === 'codeBlock'
                ? codeBlock(token.value)
                : token.type === 'quote'
                  ? token.children.map(plainOf).join('')
                  : token.type === 'list'
                    ? plainOfList(token)
                    : plainOf(token);
        const meetsBlock = isBlock(token) || isBlock(tokens[index - 1]);
        const needsBreak = meetsBlock && !!plain && !!piece && !/\s$/.test(plain) && !/^\s/.test(piece);
        return plain + (needsBreak ? '\n' : '') + piece;
    }, '');
};

export const toPlainPreview = (text: string): string => flatten(text, firstNonEmptyLine);

export const toPlainText = (text: string): string => flatten(text, value => value);

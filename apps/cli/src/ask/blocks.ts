export interface Draft {
    roomId: string;
    threadId?: string;
    text: string;
}

export interface Source {
    roomId: string;
    messageId: string;
    from: string;
    at: number;
}

export type AnswerPart =
    | { type: 'text'; text: string }
    | ({ type: 'draft' } & Draft)
    | { type: 'sources'; items: Source[] };

export type BlockType = 'draft' | 'sources';

export const FENCES: Readonly<Record<BlockType, string>> = {
    draft: 'dou-draft',
    sources: 'dou-sources',
};

export const DRAFT_FENCE = FENCES.draft;

const MAX_SOURCES = 50;

const BLOCK = /```dou-(draft|sources)[^\S\n]*\n([\s\S]*?)\n```[^\S\n]*(?=\n|$)/g;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const filled = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const parse = (body: string): unknown => {
    try {
        return JSON.parse(body);
    } catch {
        return null;
    }
};

export const readDraft = (body: string): Draft | null => {
    const value = parse(body);
    if (!isRecord(value) || !filled(value.roomId) || !filled(value.text)) return null;
    if (value.threadId !== undefined && value.threadId !== null && !filled(value.threadId)) return null;
    return {
        roomId: value.roomId,
        ...(filled(value.threadId) ? { threadId: value.threadId } : {}),
        text: value.text,
    };
};

const timeOf = (value: unknown): number => {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
    if (typeof value === 'string') {
        const parsed = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 0;
};

export const readSources = (body: string): Source[] | null => {
    const value = parse(body);
    if (!isRecord(value) || !Array.isArray(value.items)) return null;
    if (value.items.length === 0 || value.items.length > MAX_SOURCES) return null;
    const sources: Source[] = [];
    for (const item of value.items) {
        if (!isRecord(item) || !filled(item.roomId) || !filled(item.messageId)) return null;
        sources.push({
            roomId: item.roomId,
            messageId: item.messageId,
            from: typeof item.from === 'string' ? item.from : '',
            at: timeOf(item.at),
        });
    }
    return sources;
};

const readBlock = (type: BlockType, body: string): AnswerPart | null => {
    if (type === 'draft') {
        const draft = readDraft(body);
        return draft ? { type: 'draft', ...draft } : null;
    }
    const items = readSources(body);
    return items ? { type: 'sources', items } : null;
};

const pushText = (parts: AnswerPart[], text: string): void => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const last = parts[parts.length - 1];
    if (last?.type === 'text') last.text = `${last.text}\n\n${trimmed}`;
    else parts.push({ type: 'text', text: trimmed });
};

export const splitAnswer = (answer: string): AnswerPart[] => {
    const parts: AnswerPart[] = [];
    let from = 0;
    for (const match of answer.matchAll(BLOCK)) {
        const at = match.index ?? 0;
        const part = readBlock(match[1] as BlockType, match[2] ?? '');
        pushText(parts, answer.slice(from, at));
        if (part) parts.push(part);
        else pushText(parts, match[0]);
        from = at + match[0].length;
    }
    pushText(parts, answer.slice(from));
    return parts;
};

export const draftAsText = (draft: Draft): string =>
    ['```dou-draft', JSON.stringify({ roomId: draft.roomId, threadId: draft.threadId, text: draft.text }), '```'].join(
        '\n'
    );

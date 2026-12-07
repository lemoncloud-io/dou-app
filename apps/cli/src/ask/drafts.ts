export interface Draft {
    roomId: string;
    threadId?: string;
    text: string;
}

export type AnswerPart = { type: 'text'; text: string } | ({ type: 'draft' } & Draft);

export const DRAFT_FENCE = 'dou-draft';

const DRAFT_BLOCK = /```dou-draft[^\S\n]*\n([\s\S]*?)\n```[^\S\n]*(?=\n|$)/g;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const filled = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export const readDraft = (body: string): Draft | null => {
    let value: unknown;
    try {
        value = JSON.parse(body);
    } catch {
        return null;
    }
    if (!isRecord(value) || !filled(value.roomId) || !filled(value.text)) return null;
    if (value.threadId !== undefined && value.threadId !== null && !filled(value.threadId)) return null;
    return {
        roomId: value.roomId,
        ...(filled(value.threadId) ? { threadId: value.threadId } : {}),
        text: value.text,
    };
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
    for (const match of answer.matchAll(DRAFT_BLOCK)) {
        const at = match.index ?? 0;
        const draft = readDraft(match[1] ?? '');
        pushText(parts, answer.slice(from, at));
        if (draft) parts.push({ type: 'draft', ...draft });
        else pushText(parts, match[0]);
        from = at + match[0].length;
    }
    pushText(parts, answer.slice(from));
    return parts;
};

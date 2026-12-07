export type StreamNote =
    | { kind: 'session'; sessionId: string }
    | { kind: 'text'; text: string }
    | { kind: 'result'; ok: boolean; text: string; sessionId?: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

const assistantText = (message: unknown): string => {
    if (!isRecord(message) || !Array.isArray(message.content)) return '';
    return message.content
        .filter(block => isRecord(block) && block.type === 'text')
        .map(block => textOf((block as Record<string, unknown>).text))
        .join('');
};

export const readStreamLine = (line: string): StreamNote[] => {
    let value: unknown;
    try {
        value = JSON.parse(line);
    } catch {
        return [];
    }
    if (!isRecord(value)) return [];
    const sessionId = textOf(value.session_id);
    switch (value.type) {
        case 'system':
            return value.subtype === 'init' && sessionId ? [{ kind: 'session', sessionId }] : [];
        case 'assistant': {
            const text = assistantText(value.message);
            return text ? [{ kind: 'text', text }] : [];
        }
        case 'result': {
            const ok = value.subtype === 'success' && value.is_error !== true;
            const text = textOf(value.result) || (Array.isArray(value.errors) ? value.errors.join('\n') : '');
            return [{ kind: 'result', ok, text, ...(sessionId ? { sessionId } : {}) }];
        }
        default:
            return [];
    }
};

export const lineReader = (onLine: (line: string) => void) => {
    let rest = '';
    return {
        push: (chunk: string): void => {
            rest += chunk;
            let at = rest.indexOf('\n');
            while (at >= 0) {
                const line = rest.slice(0, at).trim();
                rest = rest.slice(at + 1);
                if (line) onLine(line);
                at = rest.indexOf('\n');
            }
        },
        end: (): void => {
            const line = rest.trim();
            rest = '';
            if (line) onLine(line);
        },
    };
};

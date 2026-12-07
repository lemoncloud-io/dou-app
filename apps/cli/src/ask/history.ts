import { createHash, randomUUID } from 'node:crypto';
import {
    chmodSync,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import type { AskKind, AskScope, AskTarget } from './prompts';
import type { AskEvent, AskStatus } from './runner';
import { isConversationId } from './runner';

export interface AskChips extends AskScope {
    target?: AskTarget;
}

export type StoredEvent = AskEvent & { sent?: boolean };

export interface StoredTurn {
    runId: string;
    kind: AskKind;
    prompt: string;
    chips: AskChips;
    at: number;
    status: AskStatus;
    events: StoredEvent[];
}

export interface Conversation {
    version: 1;
    conversationId: string;
    title: string;
    kind: AskKind;
    scope: AskChips;
    createdAt: number;
    updatedAt: number;
    session: { id: string; started: boolean; workDir: string };
    turns: StoredTurn[];
}

export const TITLE_LENGTH = 40;
export const ASK_DIR = 'ask';
export const WORK_DIR = 'work';

const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

export const userFolder = (userId: string): string =>
    /^[A-Za-z0-9_-][A-Za-z0-9._@-]{0,127}$/.test(userId)
        ? userId
        : `u-${createHash('sha256').update(userId).digest('hex').slice(0, 32)}`;

export const askRoot = (profile: string): string => join(profile, ASK_DIR);

export const userDir = (profile: string, userId: string): string => join(askRoot(profile), userFolder(userId));

export const workDir = (profile: string, userId: string): string => join(userDir(profile, userId), WORK_DIR);

export const ensureDir = (dir: string): void => {
    mkdirSync(dir, { recursive: true, mode: DIR_MODE });
    chmodSync(dir, DIR_MODE);
};

export const titleOf = (prompt: string): string =>
    [...prompt.replace(/\s+/g, ' ').trim()].slice(0, TITLE_LENGTH).join('');

export const lastSeq = (conversation: Conversation | null): number => {
    if (!conversation) return 0;
    let seq = 0;
    for (const turn of conversation.turns) for (const event of turn.events) seq = Math.max(seq, event.seq);
    return seq;
};

export const draftsLeft = (conversation: Conversation): number =>
    conversation.turns.reduce(
        (total, turn) => total + turn.events.filter(event => event.type === 'draft' && !event.sent).length,
        0
    );

const isConversation = (value: unknown): value is Conversation => {
    if (typeof value !== 'object' || value === null) return false;
    const record = value as Record<string, unknown>;
    return (
        record.version === 1 &&
        typeof record.conversationId === 'string' &&
        Array.isArray(record.turns) &&
        typeof record.session === 'object' &&
        record.session !== null
    );
};

export interface HistoryStore {
    dir: string;
    ids: () => string[];
    list: () => Conversation[];
    read: (conversationId: string) => Conversation | null;
    write: (conversation: Conversation) => void;
    update: (conversationId: string, change: (conversation: Conversation) => void) => Conversation | null;
    remove: (conversationId: string) => boolean;
}

export const historyStore = (dir: string): HistoryStore => {
    const fileOf = (conversationId: string): string | null =>
        isConversationId(conversationId) ? join(dir, `${conversationId.toLowerCase()}.json`) : null;

    const read = (conversationId: string): Conversation | null => {
        const file = fileOf(conversationId);
        if (!file || !existsSync(file)) return null;
        try {
            const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
            return isConversation(value) ? value : null;
        } catch {
            return null;
        }
    };

    const write = (conversation: Conversation): void => {
        const file = fileOf(conversation.conversationId);
        if (!file) throw new Error(`bad conversation id ${conversation.conversationId}`);
        ensureDir(dir);
        const temp = `${file}.${randomUUID()}.tmp`;
        writeFileSync(temp, JSON.stringify(conversation), { mode: FILE_MODE });
        chmodSync(temp, FILE_MODE);
        renameSync(temp, file);
    };

    const ids = (): string[] => {
        try {
            return readdirSync(dir)
                .filter(name => name.endsWith('.json'))
                .map(name => name.slice(0, -'.json'.length))
                .filter(isConversationId);
        } catch {
            return [];
        }
    };

    return {
        dir,
        ids,
        list: () =>
            ids()
                .map(read)
                .filter((conversation): conversation is Conversation => conversation !== null),
        read,
        write,
        update: (conversationId, change) => {
            const conversation = read(conversationId);
            if (!conversation) return null;
            change(conversation);
            write(conversation);
            return conversation;
        },
        remove: conversationId => {
            const file = fileOf(conversationId);
            if (!file || !existsSync(file)) return false;
            rmSync(file, { force: true });
            return true;
        },
    };
};

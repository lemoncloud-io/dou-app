import { emojiNameKey } from './emoji';

export interface EmojiSearchEntry {
    emoji: string;
    terms: string[];
}

const KEYWORD_SEPARATOR = '|';
const HANGUL = /[\u3131-\u318E\uAC00-\uD7A3]/;
const TRAILING_JAMO = /([\uAC00-\uD7A3])[\u3131-\u318E]+$/;
const SYLLABLE_BASE = 0xac00;
const SYLLABLE_LAST = 0xd7a3;
const FINALS = 28;

const EXACT = 0;
const PREFIX = 1;
const WITHIN = 2;
const NO_MATCH = 3;

const normalize = (text: string): string => text.normalize('NFC').toLowerCase().trim();

export const emojiSearchEntry = (emoji: string, name: string, keywords: string): EmojiSearchEntry => ({
    emoji,
    terms: [emojiNameKey(emoji), ...[name, ...keywords.split(KEYWORD_SEPARATOR)].map(normalize)].filter(Boolean),
});

const rankTerm = (term: string, token: string): number => {
    if (term === token) return EXACT;
    if (term.startsWith(token)) return PREFIX;
    if (HANGUL.test(token)) return term.includes(token) ? WITHIN : NO_MATCH;
    return term.split(/[\s-]+/).some(word => word.startsWith(token)) ? WITHIN : NO_MATCH;
};

const rankEntry = (entry: EmojiSearchEntry, tokens: string[]): number =>
    Math.max(...tokens.map(token => Math.min(...entry.terms.map(term => rankTerm(term, token)))));

const withoutLastFinal = (token: string): string | null => {
    const code = token.charCodeAt(token.length - 1);
    if (code < SYLLABLE_BASE || code > SYLLABLE_LAST) return null;
    const final = (code - SYLLABLE_BASE) % FINALS;
    return final === 0 ? null : token.slice(0, -1) + String.fromCharCode(code - final);
};

const findAll = (entries: EmojiSearchEntry[], tokens: string[]): string[] => {
    const ranked: string[][] = [[], [], []];
    for (const entry of entries) ranked[rankEntry(entry, tokens)]?.push(entry.emoji);
    return ranked.flat();
};

export const searchEmoji = (entries: EmojiSearchEntry[], query: string): string[] => {
    const tokens = normalize(query)
        .split(/\s+/)
        .map(token => emojiNameKey(token).replace(TRAILING_JAMO, '$1'))
        .filter(Boolean);
    if (tokens.length === 0) return [];
    const found = findAll(entries, tokens);
    if (found.length > 0) return found;
    const composing = withoutLastFinal(tokens[tokens.length - 1]);
    return composing ? findAll(entries, [...tokens.slice(0, -1), composing]) : [];
};

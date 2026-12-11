const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];

const SPLIT: Record<string, string> = {
    ㄳ: 'ㄱㅅ',
    ㄵ: 'ㄴㅈ',
    ㄶ: 'ㄴㅎ',
    ㄺ: 'ㄹㄱ',
    ㄻ: 'ㄹㅁ',
    ㄼ: 'ㄹㅂ',
    ㄽ: 'ㄹㅅ',
    ㄾ: 'ㄹㅌ',
    ㄿ: 'ㄹㅍ',
    ㅀ: 'ㄹㅎ',
    ㅄ: 'ㅂㅅ',
    ㅘ: 'ㅗㅏ',
    ㅙ: 'ㅗㅐ',
    ㅚ: 'ㅗㅣ',
    ㅝ: 'ㅜㅓ',
    ㅞ: 'ㅜㅔ',
    ㅟ: 'ㅜㅣ',
    ㅢ: 'ㅡㅣ',
};

const JOIN: Record<string, string> = Object.fromEntries(Object.entries(SPLIT).map(([joined, keys]) => [keys, joined]));

const SYLLABLE_FIRST = 0xac00;
const SYLLABLE_LAST = 0xd7a3;
const COMPAT_FIRST = 0x3131;
const COMPAT_LAST = 0x318e;

const isSyllable = (char: string): boolean => {
    const code = char.codePointAt(0) ?? 0;
    return code >= SYLLABLE_FIRST && code <= SYLLABLE_LAST;
};

const isCompatJamo = (char: string): boolean => {
    const code = char.codePointAt(0) ?? 0;
    return code >= COMPAT_FIRST && code <= COMPAT_LAST;
};

const isConsonant = (key: string): boolean => INITIALS.includes(key);
const isVowel = (key: string): boolean => MEDIALS.includes(key) && !SPLIT[key];

const splitJamo = (jamo: string): string[] => (jamo ? [...(SPLIT[jamo] ?? jamo)] : []);

export const toKeystrokes = (text: string): string[] =>
    [...text].flatMap(char => {
        if (isSyllable(char)) {
            const index = (char.codePointAt(0) ?? 0) - SYLLABLE_FIRST;
            const initial = INITIALS[Math.floor(index / 588)] ?? '';
            const medial = MEDIALS[Math.floor((index % 588) / 28)] ?? '';
            const final = FINALS[index % 28] ?? '';
            return [initial, ...splitJamo(medial), ...splitJamo(final)];
        }
        if (isCompatJamo(char)) return splitJamo(char);
        return [char];
    });

interface Block {
    initial?: string;
    cluster?: string;
    medial?: string;
    final?: string;
}

const blockText = (block: Block): string => {
    if (block.initial && block.medial) {
        const code =
            SYLLABLE_FIRST +
            (INITIALS.indexOf(block.initial) * 21 + MEDIALS.indexOf(block.medial)) * 28 +
            FINALS.indexOf(block.final ?? '');
        return String.fromCodePoint(code);
    }
    if (block.initial) return block.cluster ? JOIN[block.initial + block.cluster] : block.initial;
    return block.medial ?? '';
};

export const composeKeystrokes = (keys: readonly string[]): string => {
    let out = '';
    let block: Block = {};
    const flush = (next: Block = {}) => {
        out += blockText(block);
        block = next;
    };
    for (const key of keys) {
        if (isConsonant(key)) {
            const cluster = block.initial ? JOIN[block.initial + key] : undefined;
            const finalCluster = block.final ? JOIN[block.final + key] : undefined;
            if (!block.initial && !block.medial) {
                block = { initial: key };
            } else if (!block.medial && !block.cluster && cluster && FINALS.includes(cluster)) {
                block.cluster = key;
            } else if (block.initial && block.medial && !block.final && FINALS.includes(key)) {
                block.final = key;
            } else if (finalCluster && FINALS.includes(finalCluster)) {
                block.final = finalCluster;
            } else {
                flush({ initial: key });
            }
        } else if (isVowel(key)) {
            if (block.initial && !block.medial && block.cluster) {
                const carried = block.cluster;
                block.cluster = undefined;
                flush({ initial: carried, medial: key });
            } else if (block.initial && !block.medial) block.medial = key;
            else if (block.medial && !block.final && JOIN[block.medial + key]) block.medial = JOIN[block.medial + key];
            else if (block.final) {
                const [kept, moved] = SPLIT[block.final] ? [...SPLIT[block.final]] : ['', block.final];
                block.final = kept || undefined;
                flush({ initial: moved, medial: key });
            } else flush({ medial: key });
        } else {
            flush();
            out += key;
        }
    }
    flush();
    return out;
};

export interface HangulCarry {
    readonly held: readonly string[];
    readonly believed: string;
}

export type KeyboardEdit = { kind: 'delete' } | { kind: 'insert'; text: string; replacing?: boolean };

export const startHangulCarry = (sent: string): HangulCarry | null => {
    const last = [...sent].pop();
    if (!last || !(isSyllable(last) || isCompatJamo(last))) return null;
    return { held: toKeystrokes(last), believed: last };
};

const startsWith = (keys: readonly string[], prefix: readonly string[]): boolean =>
    prefix.length <= keys.length && prefix.every((key, index) => keys[index] === key);

export const applyKeyboardEdit = (
    carry: HangulCarry,
    edit: KeyboardEdit
): { carry: HangulCarry | null; text: string } => {
    const chars = [...carry.believed];
    if (edit.kind === 'insert' && chars.length === 0 && !edit.replacing) return { carry: null, text: edit.text };
    const believed = edit.kind === 'delete' ? chars.slice(0, -1).join('') : carry.believed + edit.text;
    const keys = toKeystrokes(believed);
    const keep = (held: readonly string[], text: string) => ({ carry: { held, believed }, text });
    if (keys.length === 0) return keep(carry.held, '');
    if (startsWith(keys, carry.held)) {
        const text = composeKeystrokes(keys.slice(carry.held.length));
        const syllables = [...believed];
        const released = syllables.length > 1 && syllables.at(-1) === [...text].at(-1);
        return released ? { carry: null, text } : keep(carry.held, text);
    }
    if (startsWith(carry.held, keys)) return keep(edit.kind === 'delete' && chars.length > 1 ? carry.held : keys, '');
    return { carry: null, text: composeKeystrokes(keys) };
};

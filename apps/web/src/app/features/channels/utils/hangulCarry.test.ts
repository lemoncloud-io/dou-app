import {
    applyKeyboardEdit,
    composeKeystrokes,
    type HangulCarry,
    type KeyboardEdit,
    startHangulCarry,
    toKeystrokes,
} from './hangulCarry';

const insert = (text: string): KeyboardEdit => ({ kind: 'insert', text, replacing: true });
const typed = (text: string): KeyboardEdit => ({ kind: 'insert', text, replacing: false });
const remove: KeyboardEdit = { kind: 'delete' };

const run = (sent: string, edits: KeyboardEdit[]) => {
    let carry: HangulCarry | null = startHangulCarry(sent);
    const shown: string[] = [];
    for (const edit of edits) {
        if (!carry) break;
        const step = applyKeyboardEdit(carry, edit);
        carry = step.carry;
        shown.push(step.text);
    }
    return { shown, carry };
};

describe('hangulCarry', () => {
    describe('toKeystrokes and composeKeystrokes', () => {
        it.each([
            ['가', ['ㄱ', 'ㅏ']],
            ['간', ['ㄱ', 'ㅏ', 'ㄴ']],
            ['닭', ['ㄷ', 'ㅏ', 'ㄹ', 'ㄱ']],
            ['과', ['ㄱ', 'ㅗ', 'ㅏ']],
            ['ㅋㅋ', ['ㅋ', 'ㅋ']],
            ['ㄳ', ['ㄱ', 'ㅅ']],
            ['a가', ['a', 'ㄱ', 'ㅏ']],
        ])('splits %s into the keys a keyboard types', (text, keys) => {
            expect(toKeystrokes(text)).toEqual(keys);
        });

        it.each(['가', '간', '간다', '닭이', '과일', '왜', 'ㅋㅋ', 'ㄳ', 'ㄴ', 'ㅏ', '안녕하세요', 'hi 가'])(
            'types %s back the way a two-set keyboard does',
            text => {
                expect(composeKeystrokes(toKeystrokes(text))).toBe(text);
            }
        );

        it('moves a final consonant onto a following vowel', () => {
            expect(composeKeystrokes(['ㄱ', 'ㅏ', 'ㄴ', 'ㅏ'])).toBe('가나');
            expect(composeKeystrokes(['ㄷ', 'ㅏ', 'ㄹ', 'ㄱ', 'ㅣ'])).toBe('달기');
            expect(composeKeystrokes(['ㄱ', 'ㅅ', 'ㅏ'])).toBe('ㄱ사');
        });
    });

    describe('startHangulCarry', () => {
        it('holds the last syllable or jamo of the sent text', () => {
            expect(startHangulCarry('안녕')).toEqual({ held: ['ㄴ', 'ㅕ', 'ㅇ'], believed: '녕' });
            expect(startHangulCarry('ㅋㅋ')).toEqual({ held: ['ㅋ'], believed: 'ㅋ' });
        });

        it.each(['', '가 ', '가.', 'hello', '😀'])('holds nothing after %j', sent => {
            expect(startHangulCarry(sent)).toBeNull();
        });
    });

    describe('applyKeyboardEdit', () => {
        it('shows only the consonant the keyboard joined onto the sent syllable', () => {
            expect(run('가', [remove, insert('간')]).shown).toEqual(['', 'ㄴ']);
        });

        it('keeps the next syllable when the keyboard moves the consonant on', () => {
            const { shown, carry } = run('가', [remove, insert('간'), remove, insert('가나')]);
            expect(shown).toEqual(['', 'ㄴ', '', '나']);
            expect(carry).toBeNull();
        });

        it('shows a vowel that could not join the sent syllable', () => {
            const { shown, carry } = run('가', [typed('ㅏ')]);
            expect(shown).toEqual(['ㅏ']);
            expect(carry).toBeNull();
        });

        it('splits a cluster the keyboard built from the sent final', () => {
            expect(run('각', [remove, insert('갃')]).shown).toEqual(['', 'ㅅ']);
            expect(run('ㅋ', [remove, insert('카')]).shown).toEqual(['', 'ㅏ']);
        });

        it('follows a backspace into the sent syllable and then a fresh vowel', () => {
            const { shown, carry } = run('가', [remove, insert('ㄱ'), remove, insert('가')]);
            expect(shown).toEqual(['', '', '', 'ㅏ']);
            expect(carry).toEqual({ held: ['ㄱ'], believed: '가' });
        });

        it('keeps holding while the keyboard has deleted the syllable it is about to rewrite', () => {
            expect(run('가', [remove])).toEqual({ shown: [''], carry: { held: ['ㄱ', 'ㅏ'], believed: '' } });
        });

        it('lets go and shows the new text when the keyboard writes something unrelated', () => {
            expect(run('가', [remove, insert('나')])).toEqual({ shown: ['', '나'], carry: null });
            expect(run('가', [remove, insert('ㅏ')])).toEqual({ shown: ['', 'ㅏ'], carry: null });
        });

        it('lets go when the person types again after deleting what the keyboard held', () => {
            expect(run('ㅋ', [remove, typed('ㅋ')])).toEqual({ shown: ['', 'ㅋ'], carry: null });
            expect(run('네', [remove, insert('ㄴ'), remove, typed('ㄴ')])).toEqual({
                shown: ['', '', '', 'ㄴ'],
                carry: null,
            });
        });

        it('keeps holding while the keyboard still builds on a consonant it moved off the sent syllable', () => {
            const { shown, carry } = run('간', [remove, insert('가나'), remove, insert('낟'), remove, insert('나다')]);
            expect(shown).toEqual(['', 'ㅏ', '', 'ㅏㄷ', '', 'ㅏ다']);
            expect(carry).toBeNull();
        });

        it('splits a compound final the keyboard builds from the sent final', () => {
            expect(run('가', [remove, insert('갈'), remove, insert('갉')]).shown).toEqual(['', 'ㄹ', '', 'ㄺ']);
        });

        it('lets go once a lone jamo is followed by one the keyboard cannot join', () => {
            expect(run('ㅋ', [typed('ㅋ')])).toEqual({ shown: ['ㅋ'], carry: null });
        });
    });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const locale = (lang: 'en' | 'ko'): unknown =>
    JSON.parse(readFileSync(join(__dirname, '../../../../public/locales', lang, 'translation.json'), 'utf8'));

const en = locale('en');
const ko = locale('ko');

const values = (node: unknown): string[] =>
    typeof node === 'string' ? [node] : node && typeof node === 'object' ? Object.values(node).flatMap(values) : [];

describe('cloud access wording', () => {
    const screens = ['guestCloud', 'inviteAcceptVerify'] as const;

    it('K8: no button that ends something on these screens is named 승인 끊기 or 해제', () => {
        const words = screens.flatMap(key => values((ko as Record<string, unknown>)[key]));
        expect(words.length).toBeGreaterThan(0);
        expect(words.filter(word => /승인 끊기|해제/.test(word))).toEqual([]);
    });

    it('never says guest on these screens', () => {
        const words = screens.flatMap(key => [
            ...values((ko as Record<string, unknown>)[key]),
            ...values((en as Record<string, unknown>)[key]),
        ]);
        expect(words.filter(word => /게스트|guest/i.test(word))).toEqual([]);
    });
});

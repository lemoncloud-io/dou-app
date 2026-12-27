import type { ClientChatView } from '../types';
import { isStuckText, receiptRowOf, STUCK_TEXT_MS } from './receiptRow';

const NOW = 1_000_000;
const row = (over: Partial<ClientChatView>) =>
    ({ isOwner: true, isSystem: false, createdAtMs: NOW, ...over }) as ClientChatView;
const sent = (chatNo: number, over: Partial<ClientChatView> = {}) => row({ id: `c${chatNo}`, chatNo, ...over });
const pending = (over: Partial<ClientChatView> = {}) =>
    row({ id: 't', tempId: 't', chatNo: 0, isPending: true, ...over });
const idOf = (messages: ClientChatView[]) => receiptRowOf(messages, NOW)?.id;

describe('isStuckText', () => {
    const old = NOW - STUCK_TEXT_MS - 1;

    it('is a text still pending after a minute, never a sent, fresh or uploading one', () => {
        expect(isStuckText(pending({ createdAtMs: old }), NOW)).toBe(true);
        expect(isStuckText(pending(), NOW)).toBe(false);
        expect(isStuckText(sent(1, { createdAtMs: old }), NOW)).toBe(false);
        expect(
            isStuckText(pending({ createdAtMs: old, upload$$: [{ localStatus: 'sending', localThumbUrl: '' }] }), NOW)
        ).toBe(false);
    });
});

describe('receiptRowOf', () => {
    it('is my newest message, a pending one included', () => {
        expect(idOf([sent(1), sent(2)])).toBe('c2');
        expect(idOf([sent(1), sent(2), pending()])).toBe('t');
    });

    it('passes over a text left pending by a closed app, so later messages keep their readers', () => {
        const leftover = pending({ createdAtMs: NOW - STUCK_TEXT_MS - 1 });

        expect(idOf([sent(1), leftover])).toBe('c1');
        expect(idOf([sent(1), sent(2), leftover])).toBe('c2');
    });

    it('keeps an attachment that is still uploading, however long it takes', () => {
        const upload = pending({
            createdAtMs: NOW - STUCK_TEXT_MS * 5,
            upload$$: [{ localStatus: 'sending', localThumbUrl: '' }],
        });

        expect(idOf([sent(1), upload])).toBe('t');
    });

    it('passes over failed rows, system rows and other people', () => {
        expect(
            idOf([sent(1), sent(2, { isOwner: false }), sent(3, { isSystem: true }), pending({ isFailed: true })])
        ).toBe('c1');
    });
});

import { messageGroupTime, REMEMBERED_SEND_TIMES } from './messageGroupTime';

describe('messageGroupTime', () => {
    it('keeps the time a message was sent at once the server answers with its own', () => {
        expect(messageGroupTime({ tempId: 't1', isPending: true, createdAtMs: 1000 })).toBe(1000);
        expect(messageGroupTime({ tempId: 't1', isPending: false, createdAtMs: 61_000 })).toBe(1000);
    });

    it('uses the server time of a message this page never saw pending', () => {
        expect(messageGroupTime({ tempId: 'unseen', isPending: false, createdAtMs: 5000 })).toBe(5000);
        expect(messageGroupTime({ isPending: false, createdAtMs: 6000 })).toBe(6000);
    });

    it('forgets the oldest send past its limit', () => {
        messageGroupTime({ tempId: 'oldest', isPending: true, createdAtMs: 1 });
        for (let i = 0; i < REMEMBERED_SEND_TIMES; i += 1) {
            messageGroupTime({ tempId: `later-${i}`, isPending: true, createdAtMs: 2 });
        }
        expect(messageGroupTime({ tempId: 'oldest', isPending: false, createdAtMs: 9 })).toBe(9);
    });
});

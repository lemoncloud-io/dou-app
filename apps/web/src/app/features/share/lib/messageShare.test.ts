import type { ShareDestination } from '../hooks/useShareDestinations';
import type { ResendAttachment } from '../../channels/utils/messageActions';
import { planMessageShare, sendMessageShare } from './messageShare';

const room = (id: string): ShareDestination =>
    ({ id, cid: 'cloud-a', kind: 'group', title: id, channel: { id } }) as unknown as ShareDestination;

const attachment = (name: string, contentType: string, size = 1): ResendAttachment => ({
    key: `c/${name}`,
    uploadId: name,
    name,
    contentType,
    size,
    url: `https://s3/${name}`,
    state: 'ready',
});

const photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });

describe('sendMessageShare', () => {
    it('sends the original text to every room as a plain message, with no mention', async () => {
        const sendText = jest.fn().mockResolvedValue(undefined);

        await sendMessageShare({
            destinations: [room('a'), room('b')],
            text: '@Alice look at this',
            note: '',
            files: [],
            senderOf: () => undefined,
            sendText,
        });

        expect(sendText.mock.calls).toEqual([
            [room('a'), '@Alice look at this'],
            [room('b'), '@Alice look at this'],
        ]);
    });

    it('sends the note first and then the original, in the same room', async () => {
        const order: string[] = [];
        const sendText = jest.fn(async (destination: ShareDestination, content: string) => {
            order.push(`${destination.id}:${content}`);
        });

        await sendMessageShare({
            destinations: [room('a')],
            text: 'original',
            note: '  have a look  ',
            files: [],
            senderOf: () => undefined,
            sendText,
        });

        expect(order).toEqual(['a:have a look', 'a:original']);
    });

    it('uploads the files again in every room, with the original as the caption', async () => {
        const sendA = jest.fn().mockResolvedValue(undefined);
        const sendB = jest.fn().mockResolvedValue(undefined);

        await sendMessageShare({
            destinations: [room('a'), room('b')],
            text: 'caption',
            note: '',
            files: [photo],
            senderOf: id => (id === 'a' ? sendA : sendB),
            sendText: jest.fn(),
        });

        expect(sendA).toHaveBeenCalledWith([photo], { content: 'caption' });
        expect(sendB).toHaveBeenCalledWith([photo], { content: 'caption' });
    });

    it('keeps sending to the other rooms when one fails, and reports which one', async () => {
        const failing = jest.fn().mockRejectedValue(new Error('upload failed'));
        const working = jest.fn().mockResolvedValue(undefined);

        const results = await sendMessageShare({
            destinations: [room('a'), room('b'), room('c')],
            text: '',
            note: '',
            files: [photo],
            senderOf: id => (id === 'b' ? failing : working),
            sendText: jest.fn(),
        });

        expect(working).toHaveBeenCalledTimes(2);
        expect(results.map(result => [result.destination.id, result.ok])).toEqual([
            ['a', true],
            ['b', false],
            ['c', true],
        ]);
    });
});

describe('planMessageShare', () => {
    it('keeps what a room would take and counts what it would not', () => {
        const plan = planMessageShare([
            attachment('a.jpg', 'image/jpeg'),
            attachment('page.html', 'text/html'),
            attachment('b.pdf', 'application/pdf'),
        ]);

        expect(plan.accepted.map(item => item.name)).toEqual(['a.jpg', 'b.pdf']);
        expect(plan.leftOut).toBe(1);
    });

    it('takes ten per message, as a room does', () => {
        const many = Array.from({ length: 12 }, (_, at) => attachment(`f${at}.pdf`, 'application/pdf'));

        const plan = planMessageShare(many);

        expect(plan.accepted).toHaveLength(10);
        expect(plan.leftOut).toBe(2);
    });
});

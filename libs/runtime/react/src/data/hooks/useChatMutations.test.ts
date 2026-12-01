import { act, renderHook, waitFor } from '@testing-library/react';

import type { DomainChat } from '@chatic/data-model';
import { createChatOutbox, getCloudRepositories, sendChatInCloud } from '@chatic/runtime/api/data';

import { useChatMutations } from './useChatMutations';
import { useRuntimeRepositories } from './useRuntimeRepositories';

jest.mock('@chatic/runtime/api/data', () => ({
    ...jest.requireActual('@chatic/runtime/api/data'),
    sendChatInCloud: jest.fn(),
    getCloudRepositories: jest.fn(),
}));
jest.mock('./useRuntimeRepositories', () => ({ useRuntimeRepositories: jest.fn() }));

const send = sendChatInCloud as jest.Mock;
const repositoriesOf = getCloudRepositories as jest.Mock;
const cloudCacheDelete = jest.fn();
const updateChat = jest.fn();
const deleteChat = jest.fn();
const endTrace = jest.fn();
const traceSend = jest.fn(() => ({ end: endTrace }));

const chat = (fields: Partial<DomainChat>): DomainChat => fields as DomainChat;

const failed = (over: Partial<DomainChat> = {}): DomainChat =>
    chat({ id: 'row-1', cid: 'cloud-a', channelId: 'ch-1', content: 'hello', isFailed: true, ...over });

beforeEach(() => {
    jest.clearAllMocks();
    send.mockResolvedValue(chat({ id: 'ch-1:9', chatNo: 9 }));
    cloudCacheDelete.mockResolvedValue(undefined);
    repositoriesOf.mockReturnValue({ chat: { cacheDelete: cloudCacheDelete } });
    updateChat.mockResolvedValue(chat({ id: 'ch-1:3' }));
    deleteChat.mockResolvedValue(chat({ id: 'ch-1:3' }));
    (useRuntimeRepositories as jest.Mock).mockReturnValue({ chat: { updateChat, deleteChat } });
});

describe('useChatMutations — send', () => {
    it('sends through the cloud the caller names', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.sendMessage('cloud-a', { channelId: 'ch-1', content: 'hi' });
        });

        expect(send).toHaveBeenCalledWith('cloud-a', { channelId: 'ch-1', content: 'hi' });
    });

    it.each([
        ['content', { channelId: 'ch-1', content: '' }],
        ['channel', { channelId: '', content: 'hi' }],
    ])('refuses a send without a %s and sends nothing', async (_missing, payload) => {
        const { result } = renderHook(() => useChatMutations({ traceSend }));

        await expect(result.current.sendMessage('cloud-a', payload)).rejects.toThrow(
            'channelId and content are required'
        );
        expect(send).not.toHaveBeenCalled();
        expect(traceSend).not.toHaveBeenCalled();
    });

    it('raises the sending flag while the send is out and drops it when it fails', async () => {
        let fail!: (error: Error) => void;
        send.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
        const { result } = renderHook(() => useChatMutations());

        let sending!: Promise<unknown>;
        act(() => {
            sending = result.current.sendMessage('cloud-a', { channelId: 'ch-1', content: 'hi' }).catch(() => null);
        });
        expect(result.current.isPending.send).toBe(true);

        await act(async () => {
            fail(new Error('offline'));
            await sending;
        });
        await waitFor(() => expect(result.current.isPending.send).toBe(false));
    });

    it('times a send with the trace the app gives, telling a reply from a top-level send', async () => {
        const { result } = renderHook(() => useChatMutations({ traceSend }));

        await act(async () => {
            await result.current.sendMessage('cloud-a', { channelId: 'ch-1', content: 'hi' });
            await result.current.sendMessage('cloud-a', { channelId: 'ch-1', content: 'hi', parentId: 'ch-1:3' });
        });

        expect(traceSend.mock.calls).toEqual([[{ reply: false }], [{ reply: true }]]);
        expect(endTrace.mock.calls).toEqual([['ok'], ['ok']]);
    });

    it('records a failed send as an error in the trace, and still rejects', async () => {
        send.mockRejectedValue(new Error('offline'));
        const { result } = renderHook(() => useChatMutations({ traceSend }));

        await expect(result.current.sendMessage('cloud-a', { channelId: 'ch-1', content: 'hi' })).rejects.toThrow(
            'offline'
        );
        expect(endTrace).toHaveBeenCalledWith('error');
    });
});

describe('useChatMutations — retry', () => {
    it('deletes the failed row in its own cloud, then resends it there', async () => {
        const order: string[] = [];
        cloudCacheDelete.mockImplementation(async () => void order.push('delete'));
        send.mockImplementation(async () => (order.push('send'), chat({ chatNo: 10 })));
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.retryMessage(failed({ cid: 'cloud-b' }));
        });

        expect(repositoriesOf).toHaveBeenCalledWith('cloud-b');
        expect(cloudCacheDelete).toHaveBeenCalledWith('row-1');
        expect(send).toHaveBeenCalledWith('cloud-b', { channelId: 'ch-1', content: 'hello' });
        expect(order).toEqual(['delete', 'send']);
    });

    it('retires the failed row from the outbox before it deletes and resends it', async () => {
        const remove = jest.fn();
        const order: string[] = [];
        remove.mockImplementation(() => void order.push('outbox'));
        cloudCacheDelete.mockImplementation(async () => void order.push('delete'));
        send.mockImplementation(async () => (order.push('send'), chat({ chatNo: 10 })));
        const outbox = () => ({ remove }) as never;
        const { result } = renderHook(() => useChatMutations({ outbox }));

        await act(async () => {
            await result.current.retryMessage(failed());
        });

        expect(remove).toHaveBeenCalledWith('row-1');
        expect(order).toEqual(['outbox', 'delete', 'send']);
    });

    it('sends a failed row once when the outbox already holds it and its cloud comes back', async () => {
        const outboxSends: string[] = [];
        const outbox = createChatOutbox({
            send: async entry => void outboxSends.push(entry.id),
            hasLanded: async () => false,
            discard: async () => undefined,
        });
        outbox.start();
        outbox.enqueue({
            id: 'row-1',
            cid: 'cloud-a',
            channelId: 'ch-1',
            payload: { channelId: 'ch-1', content: 'hello' },
        });
        const { result } = renderHook(() => useChatMutations({ outbox: () => outbox }));

        await act(async () => {
            await result.current.retryMessage(failed());
        });
        outbox.setReady('cloud-a', true);
        await outbox.flush();

        expect(send).toHaveBeenCalledTimes(1);
        expect(outboxSends).toEqual([]);
    });

    it('sends a row once when no outbox is given — the web case, which has no chat outbox', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.retryMessage(failed());
        });

        expect(send).toHaveBeenCalledTimes(1);
    });

    it('sends a row once when it is retried again before the first retry lands', async () => {
        const { result } = renderHook(() => useChatMutations());

        let answers: DomainChat[] = [];
        await act(async () => {
            answers = await Promise.all([result.current.retryMessage(failed()), result.current.retryMessage(failed())]);
        });

        expect(send).toHaveBeenCalledTimes(1);
        expect(cloudCacheDelete).toHaveBeenCalledTimes(1);
        expect(answers[1]).toBe(answers[0]);
    });

    it('sends a row once when two screens retry it at the same time', async () => {
        const first = renderHook(() => useChatMutations());
        const second = renderHook(() => useChatMutations());

        await act(async () => {
            await Promise.all([
                first.result.current.retryMessage(failed()),
                second.result.current.retryMessage(failed()),
            ]);
        });

        expect(send).toHaveBeenCalledTimes(1);
    });

    it("gives a second retry the first one's failure, then lets a later retry go out", async () => {
        send.mockRejectedValueOnce(new Error('offline'));
        const { result } = renderHook(() => useChatMutations());

        let outcomes: PromiseSettledResult<DomainChat>[] = [];
        await act(async () => {
            outcomes = await Promise.allSettled([
                result.current.retryMessage(failed()),
                result.current.retryMessage(failed()),
            ]);
        });
        expect(outcomes.map(outcome => outcome.status)).toEqual(['rejected', 'rejected']);
        expect(send).toHaveBeenCalledTimes(1);

        await act(async () => {
            await result.current.retryMessage(failed());
        });
        expect(send).toHaveBeenCalledTimes(2);
    });

    it('still sends two different rows retried at the same time', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await Promise.all([
                result.current.retryMessage(failed()),
                result.current.retryMessage(failed({ id: 'row-2' })),
            ]);
        });

        expect(send).toHaveBeenCalledTimes(2);
    });

    it('does not hold back a row with neither id nor temp id', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await Promise.all([
                result.current.retryMessage(failed({ id: undefined })),
                result.current.retryMessage(failed({ id: undefined })),
            ]);
        });

        expect(send).toHaveBeenCalledTimes(2);
    });

    it('keeps rows of the same id in two clouds apart', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await Promise.all([
                result.current.retryMessage(failed()),
                result.current.retryMessage(failed({ cid: 'cloud-b' })),
            ]);
        });

        expect(send).toHaveBeenCalledTimes(2);
    });

    it('falls back to the temp id and to the relay for a row with neither id nor cloud', async () => {
        const remove = jest.fn();
        const { result } = renderHook(() => useChatMutations({ outbox: () => ({ remove }) as never }));

        await act(async () => {
            await result.current.retryMessage(failed({ id: undefined, tempId: 'tmp-1', cid: undefined }));
        });

        expect(remove).toHaveBeenCalledWith('tmp-1');
        expect(repositoriesOf).toHaveBeenCalledWith('default');
        expect(cloudCacheDelete).toHaveBeenCalledWith('tmp-1');
        expect(send).toHaveBeenCalledWith('default', expect.anything());
    });

    it('keeps a row it could not resend — an empty one is refused before anything is deleted', async () => {
        const remove = jest.fn();
        const { result } = renderHook(() => useChatMutations({ outbox: () => ({ remove }) as never }));

        await expect(result.current.retryMessage(failed({ content: '' }))).rejects.toThrow();
        expect(remove).not.toHaveBeenCalled();
        expect(cloudCacheDelete).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
    });

    it('does not resend when the failed row could not be deleted', async () => {
        cloudCacheDelete.mockRejectedValue(new Error('store closed'));
        const { result } = renderHook(() => useChatMutations());

        await expect(result.current.retryMessage(failed())).rejects.toThrow('store closed');
        expect(send).not.toHaveBeenCalled();
    });

    it('times a retry like a send', async () => {
        const { result } = renderHook(() => useChatMutations({ traceSend }));

        await act(async () => {
            await result.current.retryMessage(failed({ parentId: '4' }));
        });

        expect(traceSend).toHaveBeenCalledWith({ reply: true });
        expect(endTrace).toHaveBeenCalledWith('ok');
    });

    it('carries a thread reply target, the content type and the mention across', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.retryMessage(
                failed({
                    content: '@Min {}',
                    contentType: 'block' as DomainChat['contentType'],
                    parentId: '4',
                    mention$: { userIds: ['u2'], all: 1 as never },
                })
            );
        });

        expect(send).toHaveBeenCalledWith('cloud-a', {
            channelId: 'ch-1',
            content: '@Min {}',
            contentType: 'block',
            parentId: 'ch-1:4',
            mention: { userIds: ['u2'], all: true },
        });
    });

    it('keeps a parent id that is already a full id', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.retryMessage(failed({ parentId: 'ch-1:4' }));
        });

        expect(send).toHaveBeenCalledWith('cloud-a', expect.objectContaining({ parentId: 'ch-1:4' }));
    });
});

describe('useChatMutations — unsent rows', () => {
    it('deletes an unsent row from the named cloud partition', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.deleteMessage('cloud-a', 'tmp-1');
        });

        expect(repositoriesOf).toHaveBeenCalledWith('cloud-a');
        expect(cloudCacheDelete).toHaveBeenCalledWith('tmp-1');
    });

    it("discards an unsent row from the message's own cloud, retiring its outbox entry", async () => {
        const remove = jest.fn();
        const { result } = renderHook(() => useChatMutations({ outbox: () => ({ remove }) as never }));

        await act(async () => {
            await result.current.discardMessage(failed({ cid: 'cloud-b' }));
        });

        expect(remove).toHaveBeenCalledWith('row-1');
        expect(repositoriesOf).toHaveBeenCalledWith('cloud-b');
        expect(cloudCacheDelete).toHaveBeenCalledWith('row-1');
    });

    it('discards nothing for a row with no id', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.discardMessage(failed({ id: undefined }));
        });

        expect(cloudCacheDelete).not.toHaveBeenCalled();
    });
});

describe('useChatMutations — sent messages', () => {
    it('edits through the selected cloud and marks the message while the edit is out', async () => {
        let finish!: (value: DomainChat) => void;
        updateChat.mockReturnValue(new Promise(resolve => (finish = resolve)));
        const { result } = renderHook(() => useChatMutations());

        let editing!: Promise<unknown>;
        act(() => {
            editing = result.current.editMessage('ch-1:3', 'fixed');
        });
        expect(updateChat).toHaveBeenCalledWith({ id: 'ch-1:3', content: 'fixed' });
        expect(result.current.isPending.edit.has('ch-1:3')).toBe(true);

        await act(async () => {
            finish(chat({ id: 'ch-1:3' }));
            await editing;
        });
        expect(result.current.isPending.edit.has('ch-1:3')).toBe(false);
    });

    it('deletes a sent message on the server and marks it while the delete is out', async () => {
        const { result } = renderHook(() => useChatMutations());

        await act(async () => {
            await result.current.deleteServerMessage('ch-1:3');
        });

        expect(deleteChat).toHaveBeenCalledWith({ id: 'ch-1:3' });
        expect(result.current.isPending.deleteServer.size).toBe(0);
    });

    it.each(['editMessage', 'deleteServerMessage'] as const)('refuses %s without a message id', async name => {
        const { result } = renderHook(() => useChatMutations());

        await expect((result.current[name] as (id: string, c?: string) => Promise<unknown>)('', 'x')).rejects.toThrow(
            'messageId is required'
        );
    });
});

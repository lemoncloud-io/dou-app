import { ChatLocalDataSource } from '@chatic/data-local';
import { createPartitionedMemoryStorage } from '@chatic/data-local/testing';
import type { DomainChat } from '@chatic/data-model';
import { logger } from '@chatic/logger';
import { ChatRepository } from './ChatRepository';

const channelId = 'room';
const content = 'private message';
const confirmed = { id: 'room:1', channelId, content, chatNo: 1, ownerId: 'me' } as DomainChat;

const setup = () => {
    const context = { getContext: () => ({ cid: 'cloud', uid: 'me' }), setContext: () => undefined };
    const local = new ChatLocalDataSource(context, createPartitionedMemoryStorage('chat'));
    const socket = {
        sendChat: jest.fn().mockResolvedValue(confirmed),
        getChat: jest.fn().mockResolvedValue(confirmed),
        fetchChat: jest.fn().mockResolvedValue({ list: [confirmed] }),
    };
    const repo = new ChatRepository(
        socket as unknown as ConstructorParameters<typeof ChatRepository>[0],
        local,
        context,
        { start: jest.fn(), complete: jest.fn(), read: jest.fn() }
    );
    const send = async (kind: string) => {
        if (kind === 'text') return repo.sendChat({ channelId, content });
        const id = await repo.createPendingImageChat({ channelId, content, localThumbUrls: ['blob:image'] });
        return repo.sendPendingImageChat(id, { uploadIds: ['upload'] });
    };
    const rows = async () => (await repo.cacheReadList({ channelId, limit: 50 }))?.list;
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    return { local, socket, repo, send, rows, warn };
};

afterEach(() => {
    jest.restoreAllMocks();
});

describe.each(['text', 'image'])('confirmed %s send', kind => {
    it.each(['write', 'delete'])('keeps a single sent row after a transient cache %s failure', async fault => {
        const { local, socket, send, rows, warn } = setup();
        const write = local.cacheWrite.bind(local);
        if (fault === 'write') {
            jest.spyOn(local, 'cacheWrite').mockImplementationOnce(write).mockRejectedValueOnce(new Error(content));
        } else {
            jest.spyOn(local, 'cacheDelete').mockRejectedValueOnce(new Error(content));
        }
        const sent = await send(kind);
        expect(sent).toMatchObject({ id: confirmed.id, isFailed: false, isPending: false });
        expect(await rows()).toMatchObject([{ id: confirmed.id, isFailed: false, isPending: false }]);
        expect(await local.cacheRead(sent.tempId ?? '')).toBeNull();
        expect(socket.sendChat).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalled();
        expect(JSON.stringify(warn.mock.calls)).not.toContain(content);
    });
});

it('drops the temporary row when confirmed writes keep failing and restores the message from the feed', async () => {
    const { local, repo, send, rows } = setup();
    const write = local.cacheWrite.bind(local);
    jest.spyOn(local, 'cacheWrite').mockImplementationOnce(write).mockRejectedValue(new Error('full'));
    await send('text');
    expect(await rows()).toEqual([]);
    await repo.refreshList({ channelId });
    expect(await rows()).toMatchObject([{ id: confirmed.id, isFailed: false, isPending: false }]);
});

it('still marks a rejected socket send as failed and allows a retry', async () => {
    const { repo, socket, send, rows } = setup();
    socket.sendChat.mockRejectedValueOnce(new Error('offline'));
    await expect(send('text')).rejects.toThrow('offline');
    const failed = await rows();
    expect(failed).toMatchObject([{ isFailed: true, isPending: false }]);
    if (!failed?.length) throw new Error('Missing failed message');
    await repo.cacheDelete(failed[0].id);
    await send('text');
    expect(socket.sendChat).toHaveBeenCalledTimes(2);
    expect(await rows()).toMatchObject([{ id: confirmed.id, isFailed: false }]);
});

it('shows a confirmed image once even when deleting the temporary row keeps failing', async () => {
    const { local, repo, send, rows, socket } = setup();
    const deletion = jest.spyOn(local, 'cacheDelete').mockRejectedValue(new Error('locked'));
    const sent = await send('image');
    expect(await repo.listPendingImageChats(channelId)).toEqual([]);
    expect(deletion).toHaveBeenCalledTimes(2);
    expect(await local.cacheRead(sent.tempId ?? '')).toMatchObject({ isPending: true });
    expect(await rows()).toMatchObject([{ id: confirmed.id, tempId: sent.tempId, isFailed: false, isPending: false }]);
    expect(socket.sendChat).toHaveBeenCalledTimes(1);
});

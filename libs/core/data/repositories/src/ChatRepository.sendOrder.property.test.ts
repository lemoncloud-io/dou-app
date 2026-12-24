import * as fc from 'fast-check';
import type { ChatSendPayload, DomainChat } from '@chatic/data-model';
import { ChatRepository } from './ChatRepository';
import { pendingRoomSendTurns } from './roomSendTurn';

interface Send {
    channelId: string;
    parentId?: string;
    fails: boolean;
    writeFails: boolean;
}

const roomOf = (send: Pick<Send, 'channelId' | 'parentId'>) => `${send.channelId}|${send.parentId ?? ''}`;

const sendArb: fc.Arbitrary<Send> = fc.record({
    channelId: fc.constantFrom('ch-1', 'ch-2'),
    parentId: fc.option(fc.constant('ch-1:7'), { nil: undefined }),
    fails: fc.boolean(),
    writeFails: fc.boolean(),
});

describe('ChatRepository text send order (property)', () => {
    it('emits every room’s sends in call order, whatever order cache writes and replies settle in', async () => {
        await fc.assert(
            fc.asyncProperty(fc.scheduler(), fc.array(sendArb, { minLength: 1, maxLength: 8 }), async (s, sends) => {
                const emitted: string[] = [];
                const byContent = new Map(sends.map((send, index) => [`m${index}`, send]));
                const chatSocketDataSource = {
                    sendChat: (payload: ChatSendPayload) => {
                        emitted.push(payload.content ?? '');
                        const send = byContent.get(payload.content ?? '');
                        return s.schedule(Promise.resolve(), `reply ${payload.content}`).then(() => {
                            if (send?.fails) throw new Error('reply failed');
                            return {
                                id: `${payload.channelId}:${emitted.length}`,
                                chatNo: emitted.length,
                            } as DomainChat;
                        });
                    },
                };
                const chatLocalDataSource = {
                    cacheWrite: (chat: DomainChat) => {
                        if (!chat.isPending) return Promise.resolve();
                        const send = byContent.get(chat.content ?? '');
                        return s.schedule(Promise.resolve(), `write ${chat.content}`).then(() => {
                            if (send?.writeFails) throw new Error('write failed');
                        });
                    },
                    cacheDelete: () => Promise.resolve(),
                };
                const repository = new ChatRepository(
                    chatSocketDataSource as unknown as ConstructorParameters<typeof ChatRepository>[0],
                    chatLocalDataSource as unknown as ConstructorParameters<typeof ChatRepository>[1],
                    { getContext: () => ({ cid: 'cloud-a', sid: 'site-1', uid: 'me' }), setContext: () => undefined },
                    { start: jest.fn(), complete: jest.fn(), read: jest.fn() }
                );

                const calls = sends.map((send, index) =>
                    repository
                        .sendChat({
                            channelId: send.channelId,
                            content: `m${index}`,
                            ...(send.parentId ? { parentId: send.parentId } : {}),
                        } as ChatSendPayload)
                        .catch(() => undefined)
                );
                await s.waitFor(Promise.all(calls));

                const expectedPerRoom = new Map<string, string[]>();
                sends.forEach((send, index) => {
                    if (send.writeFails) return;
                    const room = expectedPerRoom.get(roomOf(send)) ?? [];
                    room.push(`m${index}`);
                    expectedPerRoom.set(roomOf(send), room);
                });
                const emittedPerRoom = new Map<string, string[]>();
                emitted.forEach(content => {
                    const send = byContent.get(content) as Send;
                    const room = emittedPerRoom.get(roomOf(send)) ?? [];
                    room.push(content);
                    emittedPerRoom.set(roomOf(send), room);
                });
                expect(emittedPerRoom).toEqual(expectedPerRoom);
                await new Promise(resolve => setTimeout(resolve, 0));
                expect(pendingRoomSendTurns()).toBe(0);
            }),
            { numRuns: 200 }
        );
    });

    it('never has two sends of one room waiting on a reply at once', async () => {
        await fc.assert(
            fc.asyncProperty(fc.scheduler(), fc.array(sendArb, { minLength: 2, maxLength: 8 }), async (s, sends) => {
                const inFlight = new Map<string, number>();
                let overlap = false;
                const chatSocketDataSource = {
                    sendChat: async (payload: ChatSendPayload) => {
                        const room = roomOf(payload as Pick<Send, 'channelId' | 'parentId'>);
                        const count = (inFlight.get(room) ?? 0) + 1;
                        inFlight.set(room, count);
                        if (count > 1) overlap = true;
                        try {
                            await s.schedule(Promise.resolve(), `reply ${payload.content}`);
                            return { id: `${payload.channelId}:1`, chatNo: 1 } as DomainChat;
                        } finally {
                            inFlight.set(room, (inFlight.get(room) ?? 1) - 1);
                        }
                    },
                };
                const chatLocalDataSource = {
                    cacheWrite: (chat: DomainChat) =>
                        chat.isPending ? s.schedule(Promise.resolve(), `write ${chat.content}`) : Promise.resolve(),
                    cacheDelete: () => Promise.resolve(),
                };
                const repository = new ChatRepository(
                    chatSocketDataSource as unknown as ConstructorParameters<typeof ChatRepository>[0],
                    chatLocalDataSource as unknown as ConstructorParameters<typeof ChatRepository>[1],
                    { getContext: () => ({ cid: 'cloud-p', sid: 'site-1', uid: 'me' }), setContext: () => undefined },
                    { start: jest.fn(), complete: jest.fn(), read: jest.fn() }
                );

                await s.waitFor(
                    Promise.all(
                        sends.map((send, index) =>
                            repository
                                .sendChat({
                                    channelId: send.channelId,
                                    content: `m${index}`,
                                    ...(send.parentId ? { parentId: send.parentId } : {}),
                                } as ChatSendPayload)
                                .catch(() => undefined)
                        )
                    )
                );
                expect(overlap).toBe(false);
                await new Promise(resolve => setTimeout(resolve, 0));
                expect(pendingRoomSendTurns()).toBe(0);
            }),
            { numRuns: 200 }
        );
    });
});

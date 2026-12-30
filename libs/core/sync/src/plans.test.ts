import { DomainSyncScheduler } from '@lemoncloud/chatic-sockets-lib';

import { logger } from '@chatic/logger';

import { slotKeyOf } from '@chatic/transport/socket/utils/slotKey';
import { createSyncPlans } from './plans';
import { clearRefusedChannels, isChannelRefused, recordRefusedChannel } from './refusedChannels';

const mockCacheWrite = jest.fn();
const mockScopedContext: { current: (cid: string) => { cid: string; uid?: string; socketCid?: string } } = {
    current: cid => ({ cid, uid: 'user-1', socketCid: cid }),
};
const mockRepositories: { current: Record<string, unknown> | null } = { current: null };
const mockGraphRequests: string[] = [];
jest.mock('./dataGraph', () => ({
    syncDataGraph: {
        get: () => ({
            getScopedContext: (cid: string) => mockScopedContext.current(cid),
            getScopedRepositories: (cid: string) => {
                mockGraphRequests.push(cid);
                return mockRepositories.current ?? { chat: { cacheWrite: mockCacheWrite, cacheWriteMany: jest.fn() } };
            },
        }),
    },
}));
const CLOUD_1 = slotKeyOf('cloud-1');
describe('createSyncPlans — 재연결 스냅샷 유지 (ADR-0059)', () => {
    it.each(['channel', 'place', 'profile', 'join'] as const)(
        '%s plan은 onConnected에서 스냅샷을 리셋하지 않는다',
        domain => {
            const plan = createSyncPlans(CLOUD_1).find(candidate => candidate.domain === domain);
            expect(plan).toBeDefined();

            const writeSnapshot = jest.fn();
            plan?.onConnected?.({ type: domain, id: 't-1' }, { writeSnapshot } as never);

            expect(writeSnapshot).not.toHaveBeenCalled();
        }
    );
});

describe('createSyncPlans — chat 변경 반영 (sockets-lib 0.5.1 onUpdate)', () => {
    const chatOnUpdate = () => {
        const plan = createSyncPlans(CLOUD_1).find(candidate => candidate.domain === 'chat') as unknown as {
            options?: { onUpdate?: (target: unknown, changed: unknown, snapshot: unknown) => void };
        };
        return plan?.options?.onUpdate;
    };

    beforeEach(() => {
        mockCacheWrite.mockClear();
        mockGraphRequests.length = 0;
        mockScopedContext.current = cid => ({ cid, uid: 'user-1', socketCid: cid });
        mockRepositories.current = null;
    });

    it('배선돼 있다 — 없으면 변경이 다음 chat.feed까지 반영되지 않는다', () => {
        expect(chatOnUpdate()).toBeDefined();
    });

    it('편집은 바뀐 메시지를 그대로 캐시에 쓴다', () => {
        chatOnUpdate()?.(
            { type: 'chat', id: 'ch-1' },
            { id: 'ch-1:7', channelId: 'ch-1', chatNo: 7, content: '고친 내용' },
            {}
        );

        expect(mockCacheWrite).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'ch-1:7', content: '고친 내용', cid: 'cloud-1' })
        );
    });

    it('삭제는 행을 지우지 않고 hidden으로 쓴다 — deleteChat과 같은 상태로 수렴한다', () => {
        chatOnUpdate()?.(
            { type: 'chat', id: 'ch-1' },
            { id: 'ch-1:7', channelId: 'ch-1', chatNo: 7, hidden: true },
            {}
        );

        expect(mockCacheWrite).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-1:7', hidden: true }));
    });

    it("writes through the graph of the slot's own cloud", () => {
        chatOnUpdate()?.({ type: 'chat', id: 'ch-1' }, { id: 'ch-1:7', channelId: 'ch-1', chatNo: 7 }, {});

        expect(mockGraphRequests).toEqual(['cloud-1']);
        expect(mockCacheWrite).toHaveBeenCalledWith(expect.objectContaining({ cid: 'cloud-1' }));
    });
});

describe('chat plan — a push after the cache cursor was handed over', () => {
    const CHANNEL = 'ch-1';
    const TARGET = { type: 'chat', id: CHANNEL } as const;
    const request = jest.fn();
    let written: unknown[];
    let push: (data: Record<string, unknown>) => Promise<void>;
    let scheduler: DomainSyncScheduler;
    let reconnect: () => Promise<void>;

    beforeEach(() => {
        written = [];
        request.mockReset();
        mockScopedContext.current = cid => ({ cid, uid: 'user-1', socketCid: cid });
        const keep = async (rows: unknown) => void written.push(...[rows].flat());
        mockRepositories.current = { chat: { cacheWrite: keep, cacheWriteMany: keep } };

        const listeners: ((event: unknown) => void)[] = [];
        const stateListeners: ((event: unknown) => void)[] = [];
        const client = {
            state: 'connected',
            onState: (listener: (event: unknown) => void) => {
                stateListeners.push(listener);
                return () => undefined;
            },
            onMessage: (listener: (event: unknown) => void) => {
                listeners.push(listener);
                return () => undefined;
            },
            request,
        };
        const plans = createSyncPlans(CLOUD_1).filter(plan => plan.domain === 'chat');
        scheduler = new DomainSyncScheduler({ client: client as never, plans, gateSyncOnAuth: false });
        scheduler.start(TARGET);
        scheduler.updateLocalSnapshot(TARGET, { id: CHANNEL, lastNo: 3, minNo: 0, messages: [] });
        reconnect = async () => {
            for (const listener of stateListeners) listener({ next: 'connected' });
            await new Promise(resolve => setTimeout(resolve, 0));
        };
        push = async data => {
            for (const listener of listeners) {
                listener({ message: { type: 'chat.sync', data: { channelId: CHANNEL, ...data } } });
            }
            await new Promise(resolve => setTimeout(resolve, 0));
        };
    });

    afterEach(() => {
        scheduler.destroy();
        mockRepositories.current = null;
    });

    it('writes the next message from the push itself, with no read', async () => {
        await push({ id: `${CHANNEL}:4`, chatNo: 4, content: 'new' });

        expect(written).toEqual([expect.objectContaining({ id: `${CHANNEL}:4`, content: 'new' })]);
        expect(request).not.toHaveBeenCalled();
    });

    it('writes an edit and a delete of a message at or below the cursor', async () => {
        await push({ id: `${CHANNEL}:2`, chatNo: 2, content: 'edited' });
        await push({ id: `${CHANNEL}:3`, chatNo: 3, hidden: true });

        expect(written).toEqual([
            expect.objectContaining({ id: `${CHANNEL}:2`, content: 'edited' }),
            expect.objectContaining({ id: `${CHANNEL}:3`, hidden: true }),
        ]);
    });

    const baseline = (lastNo: number) => ({ id: CHANNEL, lastNo, minNo: 0, messages: [] });

    it('writes the push that follows a catch-up with no chat.feed, once the baseline moved to its head', async () => {
        scheduler.updateLocalSnapshot(TARGET, baseline(120));

        await push({ id: `${CHANNEL}:121`, chatNo: 121, content: 'new' });
        await push({ id: `${CHANNEL}:10`, chatNo: 10, content: 'edited' });

        expect(written).toEqual([
            expect.objectContaining({ id: `${CHANNEL}:121`, content: 'new' }),
            expect.objectContaining({ id: `${CHANNEL}:10`, content: 'edited' }),
        ]);
        expect(request).not.toHaveBeenCalled();
    });

    it('keeps the cursor of a push that arrived before an older baseline', async () => {
        await push({ id: `${CHANNEL}:4`, chatNo: 4, content: 'four' });
        scheduler.updateLocalSnapshot(TARGET, baseline(3));
        await push({ id: `${CHANNEL}:5`, chatNo: 5, content: 'five' });

        expect(written).toHaveLength(2);
        expect(request).not.toHaveBeenCalled();
    });

    it('keeps a baseline that landed while a gap was being read', async () => {
        let answerFeed: (page: unknown) => void = () => undefined;
        request.mockImplementation((type: string) =>
            type === 'channel.get' ? Promise.resolve({ chatNo: 6 }) : new Promise(resolve => (answerFeed = resolve))
        );
        await push({ id: `${CHANNEL}:6`, chatNo: 6, content: 'six' });
        scheduler.updateLocalSnapshot(TARGET, baseline(8));
        answerFeed({ list: [{ id: `${CHANNEL}:6`, channelId: CHANNEL, chatNo: 6 }], cursorNo: 0 });
        await new Promise(resolve => setTimeout(resolve, 0));
        request.mockClear();

        await push({ id: `${CHANNEL}:9`, chatNo: 9, content: 'nine' });

        expect(written).toContainEqual(expect.objectContaining({ id: `${CHANNEL}:9` }));
        expect(request).not.toHaveBeenCalled();
    });

    it('reads no feed on a reconnect when the baseline already stands at the head', async () => {
        scheduler.updateLocalSnapshot(TARGET, baseline(8));
        scheduler.updateLocalSnapshot(TARGET, baseline(3));
        request.mockResolvedValue({ chatNo: 8 });

        await reconnect();

        expect(request.mock.calls.map(([type]) => type)).toEqual(['channel.get']);
    });

    it.each([
        ['hands over an older baseline', 40],
        ['hands over none', null],
    ])(
        "does not raise the next account's cursor with a gap read of the last one, when it %s",
        async (_name, lastNo) => {
            let answerHead: (channel: unknown) => void = () => undefined;
            request.mockImplementationOnce(() => new Promise(resolve => (answerHead = resolve)));
            request.mockResolvedValue({ list: [], cursorNo: 0 });
            await push({ id: `${CHANNEL}:60`, chatNo: 60, content: 'sixty' });

            mockScopedContext.current = cid => ({ cid, uid: 'user-2', socketCid: cid });
            scheduler.stop(TARGET);
            answerHead({ chatNo: 60 });
            await new Promise(resolve => setTimeout(resolve, 0));
            scheduler.start(TARGET);
            if (lastNo !== null) scheduler.updateLocalSnapshot(TARGET, baseline(lastNo));
            request.mockClear();
            request.mockImplementation(async (type: string) =>
                type === 'channel.get' ? { chatNo: 61 } : { list: [], cursorNo: 0 }
            );
            await push({ id: `${CHANNEL}:61`, chatNo: 61, content: 'next' });

            expect(request).toHaveBeenCalledWith('chat.feed', expect.objectContaining({ channelId: CHANNEL }));
        }
    );

    it("does not carry one account's cursor over to the next account", async () => {
        await push({ id: `${CHANNEL}:4`, chatNo: 4, content: 'four' });
        mockScopedContext.current = cid => ({ cid, uid: 'user-2', socketCid: cid });
        scheduler.updateLocalSnapshot(TARGET, baseline(1));
        request.mockResolvedValue({ chatNo: 5, list: [], cursorNo: 0 });

        await push({ id: `${CHANNEL}:5`, chatNo: 5, content: 'five' });

        expect(request).toHaveBeenCalledWith('chat.feed', expect.objectContaining({ channelId: CHANNEL }));
    });
});

describe('join plan onRemove — 퇴장한 방의 메시지 캐시 정리 (ADR-0067)', () => {
    const onRemoveOf = (uid: string | undefined) => {
        const cacheDelete = jest.fn();
        const cacheClearByChannelId = jest.fn();
        const forgetChannelMember = jest.fn();
        mockRepositories.current = {
            join: { cacheDelete },
            chat: { cacheClearByChannelId },
            user: { forgetChannelMember },
        };
        mockScopedContext.current = cid => ({ cid, uid, socketCid: cid });

        const plan = createSyncPlans(slotKeyOf('cloud-a')).find(candidate => candidate.domain === 'join');
        const onRemove = (plan as unknown as { options: { onRemove: (target: { id: string }) => void } }).options
            .onRemove;
        return { onRemove, cacheDelete, cacheClearByChannelId, forgetChannelMember };
    };

    it("takes the person whose join is gone out of the room's cached members", () => {
        const { onRemove, forgetChannelMember } = onRemoveOf('me');

        onRemove({ id: 'ch-1@someone-else' });

        expect(forgetChannelMember).toHaveBeenCalledWith('ch-1', 'someone-else');
    });

    it.each([
        { joined: 0, joinedNo: 3, forgets: 1 },
        { joined: 0, reason: 'kicked', forgets: 1 },
        { joined: 0, forgets: 0 },
        { joined: 1, joinedNo: 3, forgets: 0 },
    ])('a synced join of %j forgets the member only when they had been in the room', ({ forgets, ...join }) => {
        const forgetChannelMember = jest.fn();
        mockRepositories.current = { join: { cacheWrite: jest.fn() }, user: { forgetChannelMember } };
        const plan = createSyncPlans(slotKeyOf('cloud-a')).find(candidate => candidate.domain === 'join');
        const { onUpdate } = (plan as unknown as { options: { onUpdate: (target: object, view: object) => void } })
            .options;

        onUpdate({ id: 'ch-1@u-1' }, { id: 'ch-1@u-1', channelId: 'ch-1', userId: 'u-1', ...join });

        expect(forgetChannelMember.mock.calls).toEqual(Array(forgets).fill(['ch-1', 'u-1']));
    });

    it('내 join이 사라지면 그 채널의 chat 캐시를 비운다', () => {
        const { onRemove, cacheDelete, cacheClearByChannelId } = onRemoveOf('me');

        onRemove({ id: 'ch-1@me' });

        expect(cacheDelete).toHaveBeenCalledWith('ch-1@me');
        expect(cacheClearByChannelId).toHaveBeenCalledWith('ch-1');
    });

    it('다른 멤버의 join이 사라지면 내 chat 캐시는 건드리지 않는다', () => {
        const { onRemove, cacheDelete, cacheClearByChannelId } = onRemoveOf('me');

        onRemove({ id: 'ch-1@someone-else' });

        expect(cacheDelete).toHaveBeenCalledWith('ch-1@someone-else');
        expect(cacheClearByChannelId).not.toHaveBeenCalled();
    });

    it("judges the join as mine by this account's uid in the slot's cloud", () => {
        const { onRemove, cacheClearByChannelId } = onRemoveOf('uid-in-a');

        onRemove({ id: 'ch-1@uid-in-a' });

        expect(cacheClearByChannelId).toHaveBeenCalledWith('ch-1');
    });

    it('합성 id가 아니면 아무것도 비우지 않는다', () => {
        const { onRemove, cacheClearByChannelId } = onRemoveOf('me');

        onRemove({ id: 'not-a-composite-id' });

        expect(cacheClearByChannelId).not.toHaveBeenCalled();
    });
});

describe('plan onStopped — 정지를 삭제 전에 남긴다', () => {
    const errorSpy = jest.spyOn(logger, 'error').mockImplementation();

    beforeEach(() => {
        errorSpy.mockClear();
        mockRepositories.current = {
            channel: { cacheDelete: jest.fn() },
            place: { cacheDelete: jest.fn() },
            profile: { cacheDelete: jest.fn() },
            join: { cacheDelete: jest.fn() },
            chat: { cacheClearByChannelId: jest.fn() },
        };
        mockScopedContext.current = cid => ({ cid, uid: 'me', socketCid: cid });
    });

    afterAll(() => errorSpy.mockRestore());

    const planOf = (domain: string) => createSyncPlans(CLOUD_1).find(candidate => candidate.domain === domain);

    const CTX = { readSnapshot: () => undefined } as never;

    const FAILURE = {
        target: { type: 'join' },
        error: new Error('404 NOT FOUND'),
        kind: 'gone' as const,
        failures: 2,
        goneStreak: 2,
    };

    it.each(['channel', 'place', 'profile', 'chat', 'join'])('%s plan이 정지를 error로 남긴다', domain => {
        planOf(domain)?.onStopped?.({ type: domain, id: 't-1' } as never, FAILURE as never, CTX);

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toBe('SYNC');
        expect(errorSpy.mock.calls[0][1]).toContain(domain);
    });

    it('정지 사유와 연속 실패 수를 함께 싣는다', () => {
        planOf('join')?.onStopped?.({ type: 'join', id: 'ch-1@me' } as never, FAILURE as never, CTX);

        const options = errorSpy.mock.calls[0][2] as { error: unknown; data: Record<string, unknown> };
        expect(options.error).toBe(FAILURE.error);
        expect(options.data).toMatchObject({ domain: 'join', kind: 'gone', failures: 2, goneStreak: 2 });
        expect(options.data.targetId).toBe('ch-1@me');
    });

    it('삭제보다 먼저 기록한다 — 삭제가 던지거나 앱이 죽어도 엔트리는 이미 나갔다', () => {
        const order: string[] = [];
        errorSpy.mockImplementation(() => void order.push('log'));
        const cacheDelete = jest.fn(() => void order.push('delete'));
        mockRepositories.current = {
            join: { cacheDelete },
            chat: { cacheClearByChannelId: jest.fn() },
            user: { forgetChannelMember: jest.fn() },
        };

        const plan = planOf('join');
        plan?.onStopped?.(
            { type: 'join', id: 'ch-1@me' } as never,
            FAILURE as never,
            {
                readSnapshot: () => undefined,
            } as never
        );

        expect(order).toEqual(['log', 'delete']);
    });
});

describe('createSyncPlans — 채널 거절 관찰이 중단 시점을 바꾸지 않는다', () => {
    const channelPolicy = () => {
        const plan = createSyncPlans(CLOUD_1).find(candidate => candidate.domain === 'channel');
        expect(plan?.failurePolicy?.decide).toBeDefined();
        return plan!.failurePolicy!;
    };

    const failure = (kind: 'gone' | 'transient', goneStreak: number, id = 'ch-1') => ({
        target: { type: 'channel' as const, id },
        error: new Error('403 FORBIDDEN - not a member of channel'),
        kind,
        failures: goneStreak,
        goneStreak,
    });

    afterEach(() => clearRefusedChannels());

    it('첫 거절은 retry로 두고, 둘째에 stop한다 — 라이브러리 기본값 그대로', () => {
        const policy = channelPolicy();

        expect(policy.decide!(failure('gone', 1))).toBe('retry');
        expect(policy.decide!(failure('gone', 2))).toBe('stop');
        expect(policy.stopAfter).toBe(2);
    });

    it('연결 문제(transient)는 몇 번이든 retry다', () => {
        const policy = channelPolicy();

        expect(policy.decide!(failure('transient', 0))).toBe('retry');
        expect(policy.decide!(failure('transient', 0))).toBe('retry');
    });

    it('첫 거절에서 이미 기억한다 — 중단을 기다리지 않는다', () => {
        const policy = channelPolicy();

        policy.decide!(failure('gone', 1));

        expect(isChannelRefused('ch-1')).toBe(true);
    });

    it('transient은 기억하지 않는다', () => {
        const policy = channelPolicy();

        policy.decide!(failure('transient', 0, 'ch-2'));

        expect(isChannelRefused('ch-2')).toBe(false);
    });
});

describe('channel plan onUpdate — a refusal outlives an answer that leaves me out', () => {
    const cachedRow = jest.fn();
    const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));
    const answer = (view: Record<string, unknown>, uid: string | undefined = 'me') => {
        mockRepositories.current = { channel: { cacheWrite: mockCacheWrite, cacheRead: cachedRow } };
        mockScopedContext.current = cid => ({ cid, uid: uid || undefined, socketCid: cid });
        const plan = createSyncPlans(CLOUD_1).find(candidate => candidate.domain === 'channel');
        const { onUpdate } = (plan as unknown as { options: { onUpdate: (target: object, view: object) => void } })
            .options;
        onUpdate({ type: 'channel', id: 'ch-1' }, { id: 'ch-1', ...view });
    };

    beforeEach(() => {
        mockCacheWrite.mockClear();
        cachedRow.mockReset().mockResolvedValue({ id: 'ch-1' });
        recordRefusedChannel('ch-1');
    });
    afterEach(() => {
        clearRefusedChannels();
        mockRepositories.current = null;
        mockScopedContext.current = cid => ({ cid, uid: 'user-1', socketCid: cid });
    });

    it('does not add a room that is not cached from an answer that leaves me out', async () => {
        cachedRow.mockResolvedValue(null);
        clearRefusedChannels();

        answer({ memberIds: ['mina'], updatedAt: 2 });
        await flush();
        expect(mockCacheWrite).not.toHaveBeenCalled();
        expect(isChannelRefused('ch-1')).toBe(true);

        answer({ memberIds: ['mina', 'me'], updatedAt: 3 });
        await flush();
        expect(mockCacheWrite).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-1', updatedAt: 3 }));
        expect(isChannelRefused('ch-1')).toBe(false);
    });

    it('does not write an answer that leaves me out once the account changed under it', async () => {
        answer({ memberIds: ['mina'], updatedAt: 2 });
        mockScopedContext.current = cid => ({ cid, uid: 'someone-else', socketCid: cid });
        await flush();

        expect(mockCacheWrite).not.toHaveBeenCalled();
    });

    it('keeps the refusal when the roster no longer lists me, and still writes the roster', async () => {
        answer({ memberIds: ['mina'] });
        await flush();

        expect(isChannelRefused('ch-1')).toBe(true);
        expect(mockCacheWrite).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-1', memberIds: ['mina'] }));
    });

    it('still trusts a roster one short of the server cap', () => {
        answer({ memberIds: Array.from({ length: 99 }, (_, index) => `u-${index}`) });

        expect(isChannelRefused('ch-1')).toBe(true);
    });

    it('clears the refusal when it does not know who I am', () => {
        answer({ memberIds: ['mina'] }, '');

        expect(isChannelRefused('ch-1')).toBe(false);
    });

    it('clears the refusal when the roster lists me again', () => {
        answer({ memberIds: ['mina', 'me'] });

        expect(isChannelRefused('ch-1')).toBe(false);
    });

    it.each([
        { name: 'no roster', view: {} },
        { name: 'an empty roster', view: { memberIds: [] } },
        {
            name: 'a roster at the server cap, which may be cut short',
            view: { memberIds: Array.from({ length: 100 }, (_, index) => `u-${index}`) },
        },
    ])('clears the refusal on an answer with $name', ({ view }) => {
        answer(view);

        expect(isChannelRefused('ch-1')).toBe(false);
    });
});

describe('plan cache writes — a failed write is logged, not lost', () => {
    let errorSpy: jest.SpyInstance;
    beforeAll(() => {
        errorSpy = jest.spyOn(logger, 'error').mockImplementation();
    });
    const failure = new Error('disk full');

    const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

    beforeEach(() => {
        errorSpy.mockClear();
        mockScopedContext.current = cid => ({ cid, uid: 'me', socketCid: cid });
    });

    afterAll(() => errorSpy.mockRestore());

    const optionsOf = (domain: string) =>
        (
            createSyncPlans(CLOUD_1).find(candidate => candidate.domain === domain) as unknown as {
                options: Record<string, (...args: unknown[]) => void>;
            }
        ).options;

    const CHAT_VIEW = { id: 'ch-1:7', channelId: 'ch-1', chatNo: 7 };

    it('logs a rejected batch write of arriving messages', async () => {
        mockRepositories.current = { chat: { cacheWriteMany: jest.fn().mockRejectedValue(failure) } };

        optionsOf('chat').onApply({ type: 'chat', id: 'ch-1' }, [CHAT_VIEW], {});
        await flush();

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toBe('SYNC');
        expect(errorSpy.mock.calls[0][1]).toContain('chat apply');
        expect((errorSpy.mock.calls[0][2] as { error: unknown }).error).toBe(failure);
    });

    it("logs a rejected write of somebody else's edit or delete", async () => {
        mockRepositories.current = { chat: { cacheWrite: jest.fn().mockRejectedValue(failure) } };

        optionsOf('chat').onUpdate({ type: 'chat', id: 'ch-1' }, { ...CHAT_VIEW, hidden: true }, {});
        await flush();

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][1]).toContain('chat update');
    });

    it('logs a repository that throws before it returns a promise', async () => {
        mockRepositories.current = {
            chat: {
                cacheWrite: () => {
                    throw failure;
                },
            },
        };

        expect(() => optionsOf('chat').onUpdate({ type: 'chat', id: 'ch-1' }, CHAT_VIEW, {})).not.toThrow();
        await flush();

        expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it('logs the other domains the same way', async () => {
        mockRepositories.current = {
            channel: {
                cacheWrite: jest.fn().mockRejectedValue(failure),
                cacheDelete: jest.fn().mockRejectedValue(failure),
            },
            place: {
                cacheWrite: jest.fn().mockRejectedValue(failure),
                cacheDelete: jest.fn().mockRejectedValue(failure),
            },
            profile: {
                cacheWrite: jest.fn().mockRejectedValue(failure),
                cacheDelete: jest.fn().mockRejectedValue(failure),
            },
            join: {
                cacheWrite: jest.fn().mockRejectedValue(failure),
                cacheDelete: jest.fn().mockRejectedValue(failure),
            },
            chat: { cacheClearByChannelId: jest.fn().mockRejectedValue(failure) },
            user: { forgetChannelMember: jest.fn().mockRejectedValue(failure) },
        };

        optionsOf('channel').onUpdate({ type: 'channel', id: 'ch-1' }, { id: 'ch-1' });
        optionsOf('channel').onRemove({ type: 'channel', id: 'ch-1' });
        optionsOf('place').onUpdate({ type: 'place', id: 'pl-1' }, { id: 'pl-1' });
        optionsOf('place').onRemove({ type: 'place', id: 'pl-1' });
        optionsOf('profile').onUpdate({ type: 'profile', id: 'u-1' }, { id: 'u-1' });
        optionsOf('profile').onRemove({ type: 'profile', id: 'u-1' });
        optionsOf('join').onUpdate({ type: 'join', id: 'ch-1@me' }, { id: 'ch-1@me' });
        optionsOf('join').onRemove({ type: 'join', id: 'ch-1@me' });
        await flush();

        expect(errorSpy.mock.calls.map(call => call[1])).toEqual([
            expect.stringContaining('channel update'),
            expect.stringContaining('channel remove'),
            expect.stringContaining('place update'),
            expect.stringContaining('place remove'),
            expect.stringContaining('profile update'),
            expect.stringContaining('profile remove'),
            expect.stringContaining('join update'),
            expect.stringContaining('join remove'),
            expect.stringContaining('member drop'),
            expect.stringContaining('chat clear on leave'),
        ]);
    });

    it('stays quiet when the writes succeed', async () => {
        mockRepositories.current = { chat: { cacheWriteMany: jest.fn().mockResolvedValue(undefined) } };

        optionsOf('chat').onApply({ type: 'chat', id: 'ch-1' }, [CHAT_VIEW], {});
        await flush();

        expect(errorSpy).not.toHaveBeenCalled();
    });
});

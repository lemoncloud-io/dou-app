import fc from 'fast-check';

import { runtimeBackend } from './runtimeBackend';
import type { RuntimeChat, RuntimeLastChat, RuntimeSurface } from './runtimeBackend';
import type { AgentCoverageGap } from './backend';

type Kind = 'feed' | 'reply' | 'reaction' | 'edit' | 'system' | 'own';

interface Step {
    upTo: number;
    wait: boolean;
}

const ownParent = (kinds: Kind[]): boolean => kinds[0] === 'own';

const toChat = (kind: Kind, index: number): RuntimeChat => ({
    id: `r1:${index + 1}`,
    channelId: 'r1',
    chatNo: index + 1,
    ownerId: kind === 'own' ? 'u1' : 'u2',
    parentId: kind === 'reply' ? '1' : undefined,
    subType: kind === 'reaction' || kind === 'edit' ? kind : undefined,
    stereo: kind === 'system' ? 'system' : undefined,
});

const delivered = async (kinds: Kind[], steps: Step[], uncached: number[]): Promise<Array<[string, boolean]>> => {
    const all = kinds.map(toChat);
    let stored: RuntimeChat[] = [];
    const cached = new Map<string, RuntimeChat>();
    let observer: ((result: RuntimeLastChat[]) => void) | undefined;
    const repositories = {
        chat: {
            cacheRead: async (id: string) => stored.find(item => item.id === id) ?? null,
            cacheReadList: async ({ limit, cursorNo }: { limit: number; cursorNo: number }) => ({
                list: [...cached.values()]
                    .filter(item => item.chatNo < cursorNo)
                    .sort((a, b) => a.chatNo - b.chatNo)
                    .slice(-limit),
            }),
            refreshList: async ({ limit, cursorNo }: { limit: number; cursorNo: number }) => {
                stored
                    .filter(item => item.chatNo < cursorNo)
                    .slice(-limit)
                    .forEach(item => cached.set(item.id, item));
                return { fetchedCount: limit, latestNo: cursorNo - 1, cursorNo: Math.max(0, cursorNo - limit) };
            },
            observeLastList: (_ids: string[], callback: (result: RuntimeLastChat[]) => void) => {
                observer = callback;
                return () => undefined;
            },
        },
        channel: { fetchList: async () => ({ list: [{ id: 'r1' }] }) },
        user: {},
    };
    const surface = {
        session: {
            getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c1' }),
            getIdentityContext: () => ({ userId: 'u1' }),
        },
        data: { getCloudRepositories: () => repositories },
    } as unknown as RuntimeSurface;
    const seen: Array<[string, boolean]> = [];
    const stop = runtimeBackend(surface).subscribe(incoming => seen.push([incoming.message.id, incoming.repliesToMe]));
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    await settle();
    for (const { upTo, wait } of [{ upTo: 0, wait: true }, ...steps, { upTo: all.length, wait: true }]) {
        stored = all.slice(0, upTo);
        stored.filter((_, index) => !uncached.includes(index)).forEach(item => cached.set(item.id, item));
        const feed = stored.filter(item => !item.parentId && !item.subType && item.stereo !== 'system');
        observer?.([{ channelId: 'r1', lastNo: upTo, chat: feed[feed.length - 1] ?? null }]);
        if (wait) await settle();
    }
    await settle();
    stop();
    return seen;
};

describe('runtimeBackend event delivery', () => {
    it('delivers each message from others once, in order, and marks the replies to me', async () => {
        const kind = fc.constantFrom<Kind>('feed', 'reply', 'reaction', 'edit', 'system', 'own');
        const run = fc.array(kind, { minLength: 1, maxLength: 12 }).chain(kinds =>
            fc.tuple(
                fc.constant(kinds),
                fc.uniqueArray(fc.record({ upTo: fc.integer({ min: 1, max: kinds.length }), wait: fc.boolean() }), {
                    maxLength: 4,
                    selector: step => step.upTo,
                }),
                fc.uniqueArray(fc.integer({ min: 0, max: kinds.length - 1 }))
            )
        );
        await fc.assert(
            fc.asyncProperty(run, async ([kinds, steps, uncached]) => {
                const expected = kinds.flatMap((value, index) =>
                    value === 'feed' || value === 'reply'
                        ? [[`r1:${index + 1}`, value === 'reply' && ownParent(kinds)]]
                        : []
                );
                const ordered = [...steps].sort((a, b) => a.upTo - b.upTo);
                expect(await delivered(kinds, ordered, uncached)).toEqual(expected);
            }),
            { numRuns: 200 }
        );
    });
});

interface Jump {
    upTo: number;
    wait: boolean;
    feedBehind: number | null;
}

interface Faults {
    absent: number[];
    uncached: number[];
    fetchFails: boolean[];
    cacheFails: boolean[];
}

const covered = async (jumps: Jump[], faults: Faults): Promise<{ seen: number[]; gaps: AgentCoverageGap[] }> => {
    const row = (chatNo: number): RuntimeChat => ({ id: `r1:${chatNo}`, channelId: 'r1', chatNo, ownerId: 'u2' });
    const exists = (no: number): boolean => !faults.absent.includes(no);
    const cached = new Set<number>();
    let head = 0;
    let fetches = 0;
    let cacheReads = 0;
    let observer: ((result: RuntimeLastChat[]) => void) | undefined;
    const repositories = {
        chat: {
            cacheRead: async () => null,
            cacheReadList: async ({ limit, cursorNo }: { limit: number; cursorNo: number }) => {
                cacheReads += 1;
                if (faults.cacheFails[(cacheReads - 1) % faults.cacheFails.length]) throw new Error('cache closed');
                return {
                    list: [...cached]
                        .filter(no => no < cursorNo)
                        .sort((a, b) => a - b)
                        .slice(-limit)
                        .map(row),
                };
            },
            refreshList: async ({ limit, cursorNo }: { limit: number; cursorNo: number }) => {
                fetches += 1;
                if (faults.fetchFails[(fetches - 1) % faults.fetchFails.length]) throw new Error('offline');
                const lowest = Math.max(1, cursorNo - limit);
                for (let no = lowest; no < Math.min(cursorNo, head + 1); no += 1) if (exists(no)) cached.add(no);
                return { fetchedCount: limit, latestNo: cursorNo - 1, cursorNo: lowest <= 1 ? 0 : lowest };
            },
            observeLastList: (_ids: string[], callback: (result: RuntimeLastChat[]) => void) => {
                observer = callback;
                return () => undefined;
            },
        },
        channel: { fetchList: async () => ({ list: [{ id: 'r1' }] }) },
        user: {},
    };
    const surface = {
        session: {
            getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c1' }),
            getIdentityContext: () => ({ userId: 'u1' }),
        },
        data: { getCloudRepositories: () => repositories },
    } as unknown as RuntimeSurface;
    const seen: number[] = [];
    const gaps: AgentCoverageGap[] = [];
    const stop = runtimeBackend(surface).subscribe(incoming => seen.push(incoming.message.chatNo), {
        onGap: ({ cloudId: _cloudId, ...gap }) => gaps.push(gap),
    });
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    await settle();
    observer?.([{ channelId: 'r1', lastNo: 0, chat: null }]);
    for (const { upTo, wait, feedBehind } of jumps) {
        for (let no = head + 1; no <= upTo; no += 1) if (exists(no) && !faults.uncached.includes(no)) cached.add(no);
        head = upTo;
        const feedNo = feedBehind === null ? 0 : upTo - feedBehind;
        observer?.([{ channelId: 'r1', lastNo: upTo, chat: feedNo > 0 && exists(feedNo) ? row(feedNo) : null }]);
        if (wait) await settle();
    }
    for (let turn = 0; turn < 4; turn += 1) await settle();
    stop();
    return { seen, gaps };
};

describe('runtimeBackend event coverage', () => {
    it('delivers or reports as a gap every number after the last seen one, never both and never neither', async () => {
        const flags = fc.array(fc.boolean(), { minLength: 1, maxLength: 6 });
        const run = fc.integer({ min: 1, max: 140 }).chain(total =>
            fc.tuple(
                fc.constant(total),
                fc.uniqueArray(
                    fc.record({
                        upTo: fc.integer({ min: 1, max: total }),
                        wait: fc.boolean(),
                        feedBehind: fc.option(fc.integer({ min: 0, max: 6 }), { nil: null }),
                    }),
                    { maxLength: 4, selector: jump => jump.upTo }
                ),
                fc.option(fc.integer({ min: 0, max: 6 }), { nil: null }),
                fc.record({
                    absent: fc.uniqueArray(fc.integer({ min: 1, max: total }), { maxLength: 20 }),
                    uncached: fc.uniqueArray(fc.integer({ min: 1, max: total }), { maxLength: 30 }),
                    fetchFails: flags,
                    cacheFails: flags,
                })
            )
        );
        await fc.assert(
            fc.asyncProperty(run, async ([total, jumps, lastFeedBehind, faults]) => {
                const ordered = [...jumps].sort((a, b) => a.upTo - b.upTo).filter(jump => jump.upTo < total);
                const all = [...ordered, { upTo: total, wait: true, feedBehind: lastFeedBehind }];
                const { seen, gaps } = await covered(all, faults);
                const coverage = Array.from({ length: total }, (_, index) => {
                    const no = index + 1;
                    const delivered = seen.filter(value => value === no).length;
                    const reported = gaps.filter(gap => gap.from <= no && no <= gap.to).length;
                    return faults.absent.includes(no) ? delivered === 0 && reported <= 1 : delivered + reported === 1;
                });
                expect(coverage).toEqual(Array.from({ length: total }, () => true));
                expect(seen).toEqual([...seen].sort((a, b) => a - b));
            }),
            { numRuns: 300 }
        );
    });
});

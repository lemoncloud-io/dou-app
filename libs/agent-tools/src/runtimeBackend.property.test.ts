import fc from 'fast-check';

import { runtimeBackend } from './runtimeBackend';
import type { RuntimeChat, RuntimeLastChat, RuntimeSurface } from './runtimeBackend';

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

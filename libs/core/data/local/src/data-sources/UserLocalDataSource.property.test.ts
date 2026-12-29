import * as fc from 'fast-check';

import { createPartitionedMemoryStorage } from '../testing';
import { UserLocalDataSource } from './UserLocalDataSource';

const RUNS = { numRuns: 200, seed: 7 };
const ROOMS = ['ch-1', 'ch-2', 'ch-3'];
const USERS = ['u-1', 'u-2', 'u-3', 'u-4'];

const users = fc.uniqueArray(fc.constantFrom(...USERS));
const rooms = fc.uniqueArray(fc.constantFrom(...ROOMS));

const step = fc.oneof(
    fc.record({ kind: fc.constant('write' as const), user: fc.constantFrom(...USERS), rooms }),
    fc.record({
        kind: fc.constant('set' as const),
        room: fc.constantFrom(...ROOMS),
        users,
        keepDeparted: fc.boolean(),
    }),
    fc.record({ kind: fc.constant('leave' as const), user: fc.constantFrom(...USERS), room: fc.constantFrom(...ROOMS) })
);

const createDataSource = () =>
    new UserLocalDataSource(
        { getContext: () => ({ cid: 'cloud-a', uid: 'me' }), setContext: () => undefined },
        createPartitionedMemoryStorage('user')
    );

describe('UserLocalDataSource room membership', () => {
    it('holds in each room exactly the cached people the last word on them put there', async () => {
        await fc.assert(
            fc.asyncProperty(fc.array(step, { maxLength: 20 }), async steps => {
                const dataSource = createDataSource();
                const model = new Map<string, Set<string>>();

                for (const action of steps) {
                    if (action.kind === 'write') {
                        await dataSource.cacheWrite({ id: action.user, name: action.user, channelIds: action.rooms });
                        model.set(action.user, new Set([...(model.get(action.user) ?? []), ...action.rooms]));
                    } else if (action.kind === 'leave') {
                        await dataSource.cacheLeaveChannel(action.user, action.room);
                        model.get(action.user)?.delete(action.room);
                    } else {
                        await dataSource.cacheSetChannelMembers(action.room, action.users, {
                            keepDeparted: action.keepDeparted,
                        });
                        for (const [user, joined] of model) {
                            if (action.users.includes(user)) joined.add(action.room);
                            else if (!action.keepDeparted) joined.delete(action.room);
                        }
                    }
                }

                for (const room of ROOMS) {
                    const stored = (await dataSource.cacheReadList({ channelId: room }))?.list ?? [];
                    const expected = [...model].filter(([, joined]) => joined.has(room)).map(([user]) => user);
                    expect(stored.map(user => user.id).sort()).toEqual(expected.sort());
                }
                for (const user of USERS) {
                    expect((await dataSource.cacheRead(user))?.name).toBe(model.has(user) ? user : undefined);
                }
            }),
            RUNS
        );
    });
});

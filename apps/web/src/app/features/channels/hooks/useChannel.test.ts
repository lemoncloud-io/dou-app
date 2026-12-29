import { act, renderHook, waitFor } from '@testing-library/react';

import { runtime, type DomainChannel } from '@chatic/runtime-react';

import { useChannel } from './useChannel';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: jest.fn(),
        },
        sync: {
            useChannelSync: jest.fn(),
            isChannelRefused: jest.fn(),
            subscribeRefusedChannels: jest.fn(),
        },
        session: {
            useSessionIdentity: jest.fn(),
        },
    })
);

const observeItem = jest.fn();
const refreshOne = jest.fn();
const unsubscribe = jest.fn();

let emit: (item: DomainChannel | null) => void = () => undefined;

const channelRow = (fields: Partial<DomainChannel> = {}): DomainChannel =>
    ({ id: 'ch-1', ownerId: 'me', memberIds: ['me', 'you'], ...fields }) as unknown as DomainChannel;

beforeEach(() => {
    jest.clearAllMocks();
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({ channel: { observeItem, refreshOne } });
    (runtime.session.useSessionIdentity as jest.Mock).mockReturnValue({ userId: 'me' });
    (runtime.sync.useChannelSync as jest.Mock).mockReturnValue(undefined);
    (runtime.sync.isChannelRefused as jest.Mock).mockReturnValue(false);
    (runtime.sync.subscribeRefusedChannels as jest.Mock).mockImplementation(() => () => undefined);
    refreshOne.mockResolvedValue(undefined);
    observeItem.mockImplementation((_id, cb) => {
        emit = cb;
        return unsubscribe;
    });
});

afterEach(() => {
    jest.useRealTimers();
});

describe('useChannel', () => {
    it('캐시에 있으면 즉시 해소한다', async () => {
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(channelRow()));

        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.channel?.id).toBe('ch-1');
        expect(result.current.isError).toBe(false);
    });

    it('캐시 miss(첫 null)를 부재로 단정하지 않고 계속 기다린다', async () => {
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(null));

        expect(result.current.isLoading).toBe(true);
        expect(result.current.channel).toBeNull();
        expect(result.current.isError).toBe(false);
    });

    it('miss 뒤에 sync가 행을 채우면 그때 해소한다', async () => {
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(null));
        expect(result.current.isLoading).toBe(true);

        act(() => emit(channelRow()));

        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.channel?.id).toBe('ch-1');
        expect(result.current.isError).toBe(false);
    });

    it('한 번 받은 행이 사라지면 즉시 부재로 해소한다 (나가기·캐시 삭제)', async () => {
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(channelRow()));
        await waitFor(() => expect(result.current.channel).not.toBeNull());

        act(() => emit(null));

        expect(result.current.isLoading).toBe(false);
        expect(result.current.channel).toBeNull();
        expect(result.current.isError).toBe(false);
    });

    it('끝내 행이 오지 않으면 무한 로딩이 아니라 에러로 끊는다', async () => {
        jest.useFakeTimers();
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(null));
        expect(result.current.isLoading).toBe(true);

        act(() => {
            jest.advanceTimersByTime(10_000);
        });

        expect(result.current.isLoading).toBe(false);
        expect(result.current.isError).toBe(true);
        expect(result.current.channel).toBeNull();
    });

    it('제한 시간 안에 행이 오면 에러로 넘어가지 않는다', async () => {
        jest.useFakeTimers();
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(channelRow()));
        act(() => {
            jest.advanceTimersByTime(10_000);
        });

        expect(result.current.isError).toBe(false);
        expect(result.current.channel?.id).toBe('ch-1');
    });

    describe('seed (ADR-0058)', () => {
        it('시드가 있으면 관측 해소 전에도 즉시 렌더 가능한 채널을 준다', () => {
            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow({ name: '시드' }) }));

            expect(result.current.isLoading).toBe(false);
            expect(result.current.channel?.id).toBe('ch-1');
            expect(result.current.isError).toBe(false);
        });

        it('id가 다른 시드는 무시한다 — 남의 행으로 방을 그리지 않는다', () => {
            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow({ id: 'ch-OTHER' }) }));

            expect(result.current.isLoading).toBe(true);
            expect(result.current.channel).toBeNull();
        });

        it('관측이 해소되면 시드가 아니라 관측 값이 이긴다', async () => {
            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow({ name: '시드' }) }));

            act(() => emit(channelRow({ name: '실제' })));

            await waitFor(() => expect(result.current.channel?.name).toBe('실제'));
        });

        it('시드가 있으면 해소 타임아웃이 에러 화면으로 넘어가지 않는다', () => {
            jest.useFakeTimers();
            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow() }));

            act(() => emit(null));
            act(() => {
                jest.advanceTimersByTime(10_000);
            });

            expect(result.current.isError).toBe(false);
            expect(result.current.channel?.id).toBe('ch-1');
        });

        it('해소된 제거(행 소멸)는 시드보다 이긴다 — 호출부의 이탈 처리가 살아 있다', async () => {
            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow() }));

            act(() => emit(channelRow()));
            await waitFor(() => expect(result.current.channel).not.toBeNull());

            act(() => emit(null));

            expect(result.current.channel).toBeNull();
        });
    });

    it('channelId가 없으면 기다리지 않고 바로 해소한다', () => {
        const { result } = renderHook(() => useChannel(null));

        expect(result.current.isLoading).toBe(false);
        expect(result.current.channel).toBeNull();
        expect(result.current.isError).toBe(false);
        expect(observeItem).not.toHaveBeenCalled();
    });

    it('channelId가 바뀌면 이전 방의 해소 상태를 물려주지 않는다', async () => {
        const { result, rerender } = renderHook(({ id }) => useChannel(id), {
            initialProps: { id: 'ch-1' },
        });

        act(() => emit(channelRow({ id: 'ch-1' })));
        await waitFor(() => expect(result.current.channel?.id).toBe('ch-1'));

        rerender({ id: 'ch-2' });

        expect(result.current.isLoading).toBe(true);
        expect(result.current.channel).toBeNull();

        act(() => emit(null));
        expect(result.current.isLoading).toBe(true);
        expect(result.current.isError).toBe(false);
    });

    it("never answers a new id with the previous room's row, not even in the render that carries it", async () => {
        const renders: Array<{ id: string; channelId: string | undefined; isLoading: boolean }> = [];
        const { result, rerender } = renderHook(
            ({ id }) => {
                const value = useChannel(id);
                renders.push({ id, channelId: value.channel?.id, isLoading: value.isLoading });
                return value;
            },
            { initialProps: { id: 'ch-1' } }
        );

        act(() => emit(channelRow({ id: 'ch-1', memberIds: ['me', 'old-member'] })));
        await waitFor(() => expect(result.current.channel?.id).toBe('ch-1'));
        renders.length = 0;

        rerender({ id: 'ch-2' });

        const underNewId = renders.filter(render => render.id === 'ch-2');
        expect(underNewId.length).toBeGreaterThan(0);
        expect(underNewId.every(render => render.channelId === undefined)).toBe(true);
        expect(underNewId.every(render => render.isLoading)).toBe(true);
    });

    it('keeps a matching seed on screen through the move, from the first render under the new id', () => {
        const renders: Array<{ id: string; channelId: string | undefined; isLoading: boolean }> = [];
        const { rerender } = renderHook(
            ({ id, seed }) => {
                const value = useChannel(id, { seed });
                renders.push({ id, channelId: value.channel?.id, isLoading: value.isLoading });
                return value;
            },
            { initialProps: { id: 'ch-1', seed: null as DomainChannel | null } }
        );
        act(() => emit(channelRow({ id: 'ch-1' })));
        renders.length = 0;

        rerender({ id: 'ch-2', seed: channelRow({ id: 'ch-2', name: 'seeded' }) });

        const underNewId = renders.filter(render => render.id === 'ch-2');
        expect(underNewId.length).toBeGreaterThan(0);
        expect(underNewId.every(render => render.channelId === 'ch-2' && !render.isLoading)).toBe(true);
    });

    it('구독과 타이머를 언마운트에서 정리한다', () => {
        jest.useFakeTimers();
        const { unmount } = renderHook(() => useChannel('ch-1'));

        unmount();

        expect(unsubscribe).toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(0);
    });

    it('소유자 판정과 멤버 수를 뷰모델로 옮긴다', async () => {
        const { result } = renderHook(() => useChannel('ch-1'));

        act(() => emit(channelRow({ ownerId: 'me', memberIds: ['me', 'you', 'them'] })));

        await waitFor(() => expect(result.current.channel).not.toBeNull());
        expect(result.current.channel?.isOwner).toBe(true);
        expect(result.current.channel?.memberCount).toBe(3);
    });

    describe('서버가 거절한 채널', () => {
        it('기다리지 않고 거절로 답한다', () => {
            (runtime.sync.isChannelRefused as jest.Mock).mockReturnValue(true);

            const { result } = renderHook(() => useChannel('ch-1'));

            expect(result.current.isForbidden).toBe(true);
            expect(result.current.isLoading).toBe(false);
            expect(result.current.isError).toBe(false);
        });

        it('불러오기 실패와 섞이지 않는다', () => {
            const { result } = renderHook(() => useChannel('ch-1'));

            expect(result.current.isForbidden).toBe(false);
        });

        it('보여 줄 행이 이미 있으면 말하지 않는다', async () => {
            (runtime.sync.isChannelRefused as jest.Mock).mockReturnValue(true);

            const { result } = renderHook(() => useChannel('ch-1'));
            act(() => emit(channelRow()));

            await waitFor(() => expect(result.current.channel?.id).toBe('ch-1'));
            expect(result.current.isForbidden).toBe(false);
        });

        describe('asks for the roster a refusal has to be read with', () => {
            let refuse: () => void = () => undefined;
            beforeEach(() => {
                (runtime.sync.subscribeRefusedChannels as jest.Mock).mockImplementation(listener => {
                    const hear = refuse;
                    refuse = () => {
                        hear();
                        (runtime.sync.isChannelRefused as jest.Mock).mockReturnValue(true);
                        listener();
                    };
                    return () => undefined;
                });
            });
            afterEach(() => (refuse = () => undefined));

            it('once, when a room it holds is refused', () => {
                renderHook(() => useChannel('ch-1'));
                act(() => emit(channelRow({ sid: 'site-1' })));
                expect(refreshOne).not.toHaveBeenCalled();

                act(() => refuse());
                act(() => emit(channelRow({ sid: 'site-1', memberIds: ['you'] })));

                expect(refreshOne.mock.calls).toEqual([['ch-1', 'site-1']]);
            });

            it('keeps the room when that read fails', async () => {
                refreshOne.mockRejectedValue(new Error('offline'));
                const { result } = renderHook(() => useChannel('ch-1'));
                act(() => emit(channelRow({ sid: 'site-1' })));

                await act(async () => refuse());

                expect(result.current.channel?.id).toBe('ch-1');
                expect(result.current.isForbidden).toBe(false);
            });

            it('not for a room it does not hold', () => {
                renderHook(() => useChannel('ch-1'));
                act(() => emit(null));

                act(() => refuse());

                expect(refreshOne).not.toHaveBeenCalled();
            });
        });

        it('does not call a seeded room refused before the cache answers', () => {
            (runtime.sync.isChannelRefused as jest.Mock).mockReturnValue(true);

            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow() }));

            expect(result.current.channel?.id).toBe('ch-1');
            expect(result.current.isForbidden).toBe(false);
        });

        it('calls a seeded room refused once the cache has answered that it holds no such room', () => {
            (runtime.sync.isChannelRefused as jest.Mock).mockReturnValue(true);

            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow() }));
            act(() => emit(null));

            expect(result.current.isForbidden).toBe(true);
        });

        it('keeps a seeded room the cache lacks while the server has refused nothing', () => {
            jest.useFakeTimers();
            const { result } = renderHook(() => useChannel('ch-1', { seed: channelRow() }));
            act(() => emit(null));
            act(() => void jest.advanceTimersByTime(10_000));

            expect(result.current.channel?.id).toBe('ch-1');
            expect(result.current.isForbidden).toBe(false);
            expect(result.current.isError).toBe(false);
        });
    });

    describe('isOwner', () => {
        it('reads my join role in a group', async () => {
            const { result } = renderHook(() => useChannel('ch-1'));
            act(() =>
                emit(channelRow({ stereo: 'private', ownerId: 'you', $join: { userId: 'me', stereo: 'owner' } } as any))
            );
            await waitFor(() => expect(result.current.channel?.isOwner).toBe(true));
        });

        it('keeps the owner after a kick leaves the removed member in $join', async () => {
            const { result } = renderHook(() => useChannel('ch-1'));
            act(() =>
                emit(
                    channelRow({ stereo: 'private', ownerId: 'me', $join: { userId: 'you', stereo: 'member' } } as any)
                )
            );
            await waitFor(() => expect(result.current.channel?.isOwner).toBe(true));
        });

        it('gives a 1:1 no owner, the inviter included', async () => {
            const { result } = renderHook(() => useChannel('ch-1'));
            act(() =>
                emit(channelRow({ stereo: 'dm', ownerId: 'me', $join: { userId: 'me', stereo: 'owner' } } as any))
            );
            await waitFor(() => expect(result.current.channel?.id).toBe('ch-1'));
            expect(result.current.channel?.isOwner).toBe(false);
        });
    });
});

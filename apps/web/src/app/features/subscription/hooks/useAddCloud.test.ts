import { createElement, type ReactNode } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';

import { useCloudSetupRecheck, useNewCloudSetup } from './useAddCloud';

const mockRetryCloudSetup = jest.fn();
let mockClouds: { id: string; status: string }[] = [];

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => ({ cloud: { retryCloudSetup: mockRetryCloudSetup } }),
            cloudsKeys: { all: ['clouds'], lists: () => ['clouds', 'list'] },
        },
    })
);
jest.mock('../../../hooks/useCloudCatalog', () => ({ useClouds: () => ({ data: { list: mockClouds } }) }));
jest.mock('../../../hooks/useMembership', () => ({ useMembershipInfo: () => ({ data: undefined }) }));

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
const listReads = () =>
    (queryClient.invalidateQueries as jest.Mock).mock.calls.filter(
        ([filters]) => JSON.stringify(filters.queryKey) === JSON.stringify(['clouds', 'list'])
    ).length;

beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockClouds = [];
    queryClient = new QueryClient();
    jest.spyOn(queryClient, 'invalidateQueries');
});

afterEach(() => {
    queryClient.clear();
    jest.useRealTimers();
});

const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

describe('useCloudSetupRecheck', () => {
    it('re-reads the cloud list every five seconds, and stops once it is turned off', async () => {
        const { rerender } = renderHook(({ on }) => useCloudSetupRecheck(on), { wrapper, initialProps: { on: true } });
        await wait(0);
        const first = listReads();

        await wait(10_000);
        expect(listReads()).toBe(first + 2);

        rerender({ on: false });
        const stopped = listReads();
        await wait(20_000);
        expect(listReads()).toBe(stopped);
    });
});

describe('useNewCloudSetup', () => {
    it('follows only the cloud it was given', () => {
        mockClouds = [
            { id: 'A', status: 'active' },
            { id: 'B', status: 'reserved' },
        ];

        expect(renderHook(() => useNewCloudSetup('B'), { wrapper }).result.current.cloud).toEqual(mockClouds[1]);
        expect(renderHook(() => useNewCloudSetup(undefined), { wrapper }).result.current.cloud).toBeUndefined();
    });

    it('re-reads the list even when the retry fails, because its answer may only have been lost', async () => {
        mockRetryCloudSetup.mockRejectedValue(new Error('timeout'));
        const { result } = renderHook(() => useNewCloudSetup('B'), { wrapper });

        await act(async () => {
            await expect(result.current.retry()).rejects.toThrow('timeout');
        });

        expect(listReads()).toBe(1);
    });
});

import { createElement, type ReactNode } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { isCloudNameHeld } from '../utils/cloudNameHold';
import { useUpdateCloudProfile } from './useUpdateCloudProfile';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: jest.fn(),
            cloudsKeys: { lists: jest.fn() },
        },
    })
);

const updateCloudMock = jest.fn();
const cacheReadMock = jest.fn();
const cacheWriteMock = jest.fn();
const cacheDeleteMock = jest.fn();
let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
const LIST_KEY = ['clouds', 'list', {}];

beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient();
    cacheReadMock.mockResolvedValue(null);
    (runtime.data.cloudsKeys.lists as jest.Mock).mockReturnValue(['clouds', 'list']);
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
        cloud: {
            updateCloud: updateCloudMock,
            cacheRead: cacheReadMock,
            cacheWrite: cacheWriteMock,
            cacheDelete: cacheDeleteMock,
        },
    });
});

describe('useUpdateCloudProfile', () => {
    it('updates the cloud entity name via the Cloud domain action', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a', name: 'My Cloud' });

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        await result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' });

        expect(updateCloudMock).toHaveBeenCalledWith({ id: 'cloud-a', name: 'My Cloud' });
    });

    it('propagates a failed cloud update', async () => {
        updateCloudMock.mockRejectedValue(new Error('boom'));

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        await expect(result.current.mutateAsync({ id: 'cloud-a', name: 'x' })).rejects.toThrow('boom');
    });

    it('fails the save when the answer carries a different name — an older server drops the rename', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a', name: 'Old Name' });
        queryClient.setQueryData(LIST_KEY, { list: [{ id: 'cloud-a', name: 'Old Name' }] });

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });

        await expect(result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' })).rejects.toThrow();
        expect(queryClient.getQueryData(LIST_KEY)).toEqual({ list: [{ id: 'cloud-a', name: 'Old Name' }] });
    });

    it('fails the save when the answer carries no name, and puts the local copy back as it was', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a' });
        cacheReadMock.mockResolvedValue({ id: 'cloud-a', name: 'Old Name' });

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });

        await expect(result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' })).rejects.toThrow();
        expect(cacheDeleteMock).toHaveBeenCalledWith('cloud-a');
        expect(cacheWriteMock).toHaveBeenCalledWith({ id: 'cloud-a', name: 'Old Name' });
    });

    it('drops the local copy the typed name was written to when there was none before', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a' });
        cacheReadMock.mockResolvedValue(null);

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });

        await expect(result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' })).rejects.toThrow();
        expect(cacheDeleteMock).toHaveBeenCalledWith('cloud-a');
        expect(cacheWriteMock).not.toHaveBeenCalled();
    });

    it('takes the typed name out of the local copy when the request itself fails', async () => {
        updateCloudMock.mockRejectedValue(new Error('400'));
        cacheReadMock.mockResolvedValue({ id: 'cloud-a', cid: 'cloud-a' });

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });

        await expect(result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' })).rejects.toThrow('400');
        expect(cacheDeleteMock).toHaveBeenCalledWith('cloud-a');
        expect(cacheWriteMock).toHaveBeenCalledWith({ id: 'cloud-a', cid: 'cloud-a' });
    });

    it('puts the name the server answered with into the cloud list, and leaves the other rows', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a', name: 'My Cloud' });
        queryClient.setQueryData(LIST_KEY, {
            list: [
                { id: 'cloud-a', name: 'Old Name' },
                { id: 'cloud-b', name: 'Lime' },
            ],
        });

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        await result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' });

        expect(queryClient.getQueryData(LIST_KEY)).toEqual({
            list: [
                { id: 'cloud-a', name: 'My Cloud' },
                { id: 'cloud-b', name: 'Lime' },
            ],
        });
    });

    it('drops a list read that was already out, so its old name does not land over the saved one', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a', name: 'My Cloud' });
        const old = { list: [{ id: 'cloud-a', name: 'Old Name' }] };
        queryClient.setQueryData(LIST_KEY, old);
        let answer: (value: typeof old) => void = () => undefined;
        const read = queryClient
            .fetchQuery({ queryKey: LIST_KEY, queryFn: () => new Promise<typeof old>(resolve => (answer = resolve)) })
            .catch(() => undefined);

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        await result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' });
        answer(old);
        await read;

        expect(queryClient.getQueryData(LIST_KEY)).toEqual({ list: [{ id: 'cloud-a', name: 'My Cloud' }] });
    });

    it('holds the typed name while it saves and right after, so a lagging list cannot replace it', async () => {
        let answer: (value: unknown) => void = () => undefined;
        updateCloudMock.mockReturnValue(new Promise(resolve => (answer = resolve)));

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        const saving = result.current.mutateAsync({ id: 'cloud-held', name: 'My Cloud' });
        await waitFor(() => expect(updateCloudMock).toHaveBeenCalled());
        expect(isCloudNameHeld('cloud-held', Date.now() + 60_000)).toBe(true);

        answer({ id: 'cloud-held', name: 'My Cloud' });
        await saving;
        expect(isCloudNameHeld('cloud-held', Date.now())).toBe(true);
        expect(isCloudNameHeld('cloud-held', Date.now() + 60_000)).toBe(false);
    });

    it('lets the list name the cloud again when the save fails', async () => {
        updateCloudMock.mockRejectedValue(new Error('boom'));

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        await expect(result.current.mutateAsync({ id: 'cloud-failed', name: 'x' })).rejects.toThrow('boom');

        expect(isCloudNameHeld('cloud-failed', Date.now())).toBe(false);
    });

    it('does not re-read the cloud list after a save — the list answers with the old name for a moment', async () => {
        updateCloudMock.mockResolvedValue({ id: 'cloud-a', name: 'My Cloud' });
        const listRead = jest.fn().mockResolvedValue({ list: [{ id: 'cloud-a', name: 'Old Name' }] });
        await queryClient.fetchQuery({ queryKey: LIST_KEY, queryFn: listRead });
        const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
        const refetch = jest.spyOn(queryClient, 'refetchQueries');

        const { result } = renderHook(() => useUpdateCloudProfile(), { wrapper });
        await result.current.mutateAsync({ id: 'cloud-a', name: 'My Cloud' });

        expect(invalidate).not.toHaveBeenCalled();
        expect(refetch).not.toHaveBeenCalled();
        expect(listRead).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(false);
        expect(queryClient.getQueryData(LIST_KEY)).toEqual({ list: [{ id: 'cloud-a', name: 'My Cloud' }] });
    });
});

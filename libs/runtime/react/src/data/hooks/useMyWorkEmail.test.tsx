import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';

import type { RuntimeGroups } from './runtimeGroups';
import { createMyWorkEmailHook, WORK_EMAIL_WAIT_MS } from './useMyWorkEmail';

const getMyWorkEmail = jest.fn();
const updateMyWorkEmail = jest.fn();
let selectedCloudId = 'cloud-a';
let isVerified = true;

const useMyWorkEmail = createMyWorkEmailHook(
    () =>
        ({
            data: { useRuntimeRepositories: () => ({ user: { getMyWorkEmail, updateMyWorkEmail } }) },
            session: {
                useSessionSelection: () => ({ selectedCloudId }),
                useSessionIdentity: () => ({ userId: 'me' }),
            },
            connection: { useRuntimeSocketState: () => ({ isVerified }) },
        }) as unknown as RuntimeGroups
);

const render = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return renderHook(() => useMyWorkEmail(), { wrapper });
};

beforeEach(() => {
    jest.resetAllMocks();
    selectedCloudId = 'cloud-a';
    isVerified = true;
    getMyWorkEmail.mockResolvedValue('kim@company.com');
});

describe('useMyWorkEmail', () => {
    it('reads the registered address', async () => {
        const { result } = render();
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', email: 'kim@company.com' }));
    });

    it('asks nothing until the socket is verified', () => {
        isVerified = false;
        const { result } = render();
        expect(result.current.status).toBe('loading');
        expect(getMyWorkEmail).not.toHaveBeenCalled();
    });

    it('says it could not load when the socket stays away, and reads once it is back', async () => {
        jest.useFakeTimers();
        isVerified = false;
        const { result, rerender } = render();
        act(() => jest.advanceTimersByTime(WORK_EMAIL_WAIT_MS));
        expect(result.current.status).toBe('error');
        jest.useRealTimers();

        isVerified = true;
        rerender();
        await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', email: 'kim@company.com' }));
    });

    it('asks nothing while its screen is closed', () => {
        const client = new QueryClient();
        const { result } = renderHook(() => useMyWorkEmail({ enabled: false }), {
            wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
        });
        expect(result.current.status).toBe('loading');
        expect(getMyWorkEmail).not.toHaveBeenCalled();
    });

    it.each([
        ['a server without the action', Object.assign(new Error('403 NOT ALLOWED'), { errorCode: 403 })],
        ['an error that only says so in its message', new Error('403 NOT ALLOWED - action')],
        ['an installed app without the method', Object.assign(new Error('x'), { code: 'RUNTIME_NOT_AVAILABLE' })],
    ])('is unavailable, without a retry, on %s', async (_name, error) => {
        getMyWorkEmail.mockRejectedValue(error);
        const { result } = render();
        await waitFor(() => expect(result.current.status).toBe('unavailable'));
        expect(getMyWorkEmail).toHaveBeenCalledTimes(1);
    });

    it('reports any other failure after one retry and reads again on request', async () => {
        getMyWorkEmail.mockRejectedValue(new Error('503 UNAVAILABLE'));
        const { result } = render();
        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(getMyWorkEmail).toHaveBeenCalledTimes(2);

        getMyWorkEmail.mockResolvedValue('');
        act(() => result.current.retry());
        await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', email: '' }));
    });

    it('shows what the server stored after a save, and keeps the old value when it refuses', async () => {
        const { result } = render();
        await waitFor(() => expect(result.current.status).toBe('ready'));

        updateMyWorkEmail.mockResolvedValue('lee@company.com');
        await act(async () => {
            await expect(result.current.save('lee@company.com')).resolves.toBe('lee@company.com');
        });
        await waitFor(() => expect(result.current.email).toBe('lee@company.com'));

        updateMyWorkEmail.mockRejectedValue(new Error('not stored'));
        await act(async () => {
            await expect(result.current.save('park@company.com')).rejects.toThrow('not stored');
        });
        expect(result.current.email).toBe('lee@company.com');
    });

    it("never shows one cloud's address in another", async () => {
        const { result, rerender } = render();
        await waitFor(() => expect(result.current.email).toBe('kim@company.com'));

        getMyWorkEmail.mockReturnValue(new Promise(() => undefined));
        selectedCloudId = 'cloud-b';
        rerender();
        expect(result.current).toMatchObject({ status: 'loading', email: '' });
    });
});

import { act, renderHook } from '@testing-library/react';

import { useProviderSignIn } from './useProviderSignIn';

type ResultMessage = { success: boolean; data?: unknown; error?: { code: string; message?: string } };

const mockToast = jest.fn();
let mockDeliver: ((message: ResultMessage) => void) | null = null;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));
jest.mock('@chatic/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useLoginRelaySocial: () => ({ mutateAsync: jest.fn() }),
            createCredentialsByProvider: jest.fn(),
        },
        get signIn() {
            return {
                ...require('@chatic/runtime-react/testing').browserSignIn(),
                providerSignIn: {
                    providers: ['google'],
                    start: jest.fn(),
                    onResult: (listener: (message: ResultMessage) => void) => {
                        mockDeliver = listener;
                        return () => undefined;
                    },
                    credential: jest.fn(),
                },
            };
        },
    })
);

beforeEach(() => {
    jest.clearAllMocks();
    mockDeliver = null;
});

const failWith = async (code: string) => {
    const hook = renderHook(() => useProviderSignIn(jest.fn()));
    act(() => hook.result.current.start('google'));
    expect(hook.result.current.pending).toBe('google');
    await act(async () => mockDeliver?.({ success: false, error: { code, message: 'x' } }));
    return hook;
};

describe('useProviderSignIn', () => {
    it.each(['EXPIRED', 'NOT_STARTED'])(
        'says the sign-in expired when the shell refuses a link with %s',
        async code => {
            const hook = await failWith(code);

            expect(mockToast).toHaveBeenCalledWith(
                expect.objectContaining({ description: 'mypageLogin.oauthStale', variant: 'destructive' })
            );
            expect(hook.result.current.pending).toBeNull();
        }
    );

    it('sends a profile of the other stage to the phone sign-in', async () => {
        await failWith('OTHER_STAGE');

        expect(mockToast).toHaveBeenCalledWith(
            expect.objectContaining({ description: 'mypageLogin.oauthOtherStage', variant: 'destructive' })
        );
    });

    it('treats a sheet closed with no credential as a cancel: no toast, buttons usable again', async () => {
        const onSignedIn = jest.fn();
        const hook = renderHook(() => useProviderSignIn(onSignedIn));
        act(() => hook.result.current.start('google'));

        await act(async () => mockDeliver?.({ success: true, data: { result: null } }));

        expect(mockToast).not.toHaveBeenCalled();
        expect(onSignedIn).not.toHaveBeenCalled();
        expect(hook.result.current.pending).toBeNull();
    });

    it('keeps the generic description for any other failure', async () => {
        await failWith('OPEN_FAILED');

        expect(mockToast).toHaveBeenCalledWith(
            expect.objectContaining({ description: 'mypageLogin.errorDescription' })
        );
    });
});

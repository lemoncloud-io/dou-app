import { renderHook } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { beginChatSendTrace } from '../../../runtime/perf';
import { useChatMutations } from './useChatMutations';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useChatMutations: jest.fn(() => ({ sendMessage: jest.fn() })) },
    })
);
jest.mock('../../../runtime/perf', () => ({ beginChatSendTrace: jest.fn() }));

describe('useChatMutations', () => {
    it('binds the shared hook to the chat_send trace and to no outbox, since web runs none', () => {
        const { result } = renderHook(() => useChatMutations());

        expect(runtime.data.useChatMutations).toHaveBeenCalledWith({ traceSend: beginChatSendTrace });
        expect(result.current.sendMessage).toBeDefined();
    });

    it('hands the shared hook the same options on every render', () => {
        const { rerender } = renderHook(() => useChatMutations());
        rerender();

        const calls = (runtime.data.useChatMutations as jest.Mock).mock.calls;
        expect(calls[calls.length - 1][0]).toBe(calls[calls.length - 2][0]);
    });
});

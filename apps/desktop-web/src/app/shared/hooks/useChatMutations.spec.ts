import { describe, expect, it, vi } from 'vitest';

import { renderHook } from '@testing-library/react';

const sharedHook = vi.hoisted(() => vi.fn((_options: unknown) => ({ retryMessage: vi.fn() })));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: { useChatMutations: (options: unknown) => sharedHook(options) },
    })
);

import { getChatOutbox } from './useChatOutbox';
import { useChatMutations } from './useChatMutations';

describe('useChatMutations', () => {
    it('binds the shared hook to the chat outbox, so a retry or discard retires the queued row', () => {
        const { result } = renderHook(() => useChatMutations());

        expect(sharedHook).toHaveBeenCalledWith({ outbox: getChatOutbox });
        expect(result.current.retryMessage).toBeDefined();
    });
});

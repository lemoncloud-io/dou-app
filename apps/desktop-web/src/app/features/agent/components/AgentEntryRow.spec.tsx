import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { AgentApi } from '@chatic/host-web-desktop-shell';

const shell = vi.hoisted(() => ({ api: undefined as AgentApi | undefined }));
vi.mock('@chatic/host-web-desktop-shell', async importOriginal => ({
    ...(await importOriginal<object>()),
    getAgentApi: () => shell.api,
}));

import '../../../../i18n';

import { AgentEntryRow } from './AgentEntryRow';

const renderRow = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={client}>
            <MemoryRouter>
                <AgentEntryRow />
            </MemoryRouter>
        </QueryClientProvider>
    );
    return client;
};

describe('AgentEntryRow', () => {
    beforeEach(() => {
        cleanup();
        shell.api = undefined;
    });

    it('shows nothing when the shell has no agent API', () => {
        renderRow();
        expect(screen.queryByText('Claude')).toBeNull();
    });

    it.each([
        [{ kind: 'absent' }, false],
        [{ kind: 'page', reason: 'not-moved' }, true],
        [{ kind: 'serving' }, true],
    ])('shows the entry for %j only when the engine exists: %s', async (state, shown) => {
        const request = vi.fn(async () => ({ ok: true as const, value: state }));
        shell.api = { request };
        const client = renderRow();
        await waitFor(() => expect(request).toHaveBeenCalled());
        await waitFor(() => expect(client.isFetching()).toBe(0));
        expect(screen.queryByText('Claude') !== null).toBe(shown);
    });

    it('shows the entry when the engine exists, even while the window holds the session', async () => {
        shell.api = { request: async () => ({ ok: true, value: { kind: 'page', reason: 'not-moved' } }) };
        renderRow();
        expect(await screen.findByText('Claude')).toBeTruthy();
    });
});

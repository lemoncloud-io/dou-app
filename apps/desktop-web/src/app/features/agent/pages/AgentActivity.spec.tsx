import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { AgentRequest, AgentResult } from '@chatic/host-web-desktop-shell';

const shell = vi.hoisted(() => ({
    answer: null as unknown as (request: AgentRequest) => AgentResult,
    request: vi.fn(),
}));
vi.mock('@chatic/host-web-desktop-shell', async importOriginal => ({
    ...(await importOriginal<object>()),
    getAgentApi: () => ({ request: shell.request }),
}));

import '../../../../i18n';

import { AgentActivity } from './AgentActivity';

const ok = (value: unknown): AgentResult => ({ ok: true, value });
const ENTRIES = [
    { id: 'a1', at: 1_000, tool: 'messages_read', kind: 'read', room: 'r1', ok: true },
    { id: 'a3', at: 3_000, tool: 'message_send', kind: 'post', room: 'r2', ok: false, error: 'tier_read_only' },
    { at: 2_000, tool: 'screenshot', kind: 'screen', ok: true },
];
const ROOMS = [
    { id: 'r1', title: 'Design' },
    { id: 'r2', title: 'Release' },
];

const engine =
    (extra: Partial<Record<string, AgentResult>> = {}) =>
    (request: AgentRequest): AgentResult =>
        extra[request.action] ?? { activity: ok(ENTRIES), rooms: ok(ROOMS) }[request.action] ?? ok({});

const show = (rooms: unknown = ROOMS) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    if (rooms) client.setQueryData(['agent', 'rooms'], rooms);
    return render(
        <QueryClientProvider client={client}>
            <AgentActivity />
        </QueryClientProvider>
    );
};

const deletes = () =>
    shell.request.mock.calls
        .map(([request]) => request as AgentRequest)
        .filter(request => request.action === 'deleteActivity');

const rows = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('AgentActivity', () => {
    beforeEach(() => {
        shell.request.mockReset();
        shell.request.mockImplementation(async (request: AgentRequest) => shell.answer(request));
    });
    afterEach(cleanup);

    it('lists what Claude did, newest first, with room names and why a call was blocked', async () => {
        shell.answer = engine();
        show();

        expect(await screen.findByText('Posted in Release')).toBeTruthy();
        expect(rows().map(row => row.textContent)).toEqual([
            expect.stringContaining('Posted in Release'),
            expect.stringContaining('Captured the DoU window'),
            expect.stringContaining('Read messages in Design'),
        ]);
        expect(rows()[0].textContent).toContain('Blocked · only reading is allowed');
    });

    it('narrows the list by kind', async () => {
        shell.answer = engine();
        show();
        await screen.findByText('Posted in Release');

        fireEvent.click(screen.getByRole('button', { name: 'Read' }));

        expect(rows()).toHaveLength(1);
        expect(rows()[0].textContent).toContain('Read messages in Design');
        expect(screen.getByRole('button', { name: 'Read' }).getAttribute('aria-pressed')).toBe('true');
    });

    it('deletes one entry through the shell and reads the list again', async () => {
        shell.answer = engine({ deleteActivity: ok({ deleted: 1 }) });
        show();
        await screen.findByText('Posted in Release');

        fireEvent.click(within(rows()[0]).getByRole('button', { name: /^Delete “/ }));

        expect(await screen.findByText('Activity deleted.')).toBeTruthy();
        expect(deletes()).toEqual([{ action: 'deleteActivity', ids: ['a3'], language: 'en' }]);
        await waitFor(() =>
            expect(
                shell.request.mock.calls.filter(([request]) => request.action === 'activity').length
            ).toBeGreaterThan(1)
        );
    });

    it('offers no delete for an entry without an id', async () => {
        shell.answer = engine();
        show();
        await screen.findByText('Captured the DoU window');

        expect(within(rows()[1]).queryByRole('button')).toBeNull();
    });

    it('deletes everything only through the shell, and shows its words when the person keeps it', async () => {
        shell.answer = engine({ deleteActivity: { ok: false, code: 'not_allowed', message: 'Kept the activity.' } });
        show();
        await screen.findByText('Posted in Release');

        fireEvent.click(screen.getByRole('button', { name: 'Delete all' }));

        expect((await screen.findByRole('alert')).textContent).toBe('Kept the activity.');
        expect(deletes()).toEqual([{ action: 'deleteActivity', all: true, language: 'en' }]);
        expect(rows()).toHaveLength(3);
    });

    it('says when the entry was already gone', async () => {
        shell.answer = engine({ deleteActivity: ok({ deleted: 0 }) });
        show();
        await screen.findByText('Posted in Release');

        fireEvent.click(within(rows()[0]).getByRole('button', { name: /^Delete “/ }));

        expect(await screen.findByText('That entry was already gone.')).toBeTruthy();
    });

    it('names a tool it does not know, without asking the engine for rooms', async () => {
        shell.answer = engine({
            activity: ok([{ id: 'x', at: 1, tool: 'studio_push', kind: 'other', room: 'r9', ok: true }]),
        });
        show(null);

        expect(await screen.findByText('Used studio_push')).toBeTruthy();
        expect(shell.request.mock.calls.filter(([request]) => request.action === 'rooms')).toHaveLength(0);
    });

    it('names the room only from what the permissions tab already read', async () => {
        shell.answer = engine({
            activity: ok([{ id: 'x', at: 1, tool: 'message_send', kind: 'post', room: 'r9', ok: true }]),
        });
        show(null);

        expect(await screen.findByText('Posted in a room')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Delete “Posted in a room”' })).toBeTruthy();
        expect(shell.request.mock.calls.filter(([request]) => request.action === 'rooms')).toHaveLength(0);
    });

    it('says when nothing happened yet', async () => {
        shell.answer = engine({ activity: ok([]) });
        show();

        expect(await screen.findByText(/Nothing yet/)).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Delete all' })).toBeNull();
    });
});

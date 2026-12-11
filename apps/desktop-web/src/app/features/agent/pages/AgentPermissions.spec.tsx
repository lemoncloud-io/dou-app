import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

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

const names = vi.hoisted(() => ({ byId: new Map<string, string>() }));
vi.mock('../../../shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    useAuthorNames: () => names.byId,
}));

import '../../../../i18n';

import { useKnownChannelsStore } from '../../../shared';
import { AgentPermissions } from './AgentPermissions';

const ok = (value: unknown): AgentResult => ({ ok: true, value });
const limits = { perMinute: 10, perHour: 100 };
const ROOMS = [
    { id: 'r1', title: 'Design' },
    { id: 'r2', title: 'Release' },
];

const engine =
    (settings: Record<string, unknown>, extra: Partial<Record<string, AgentResult>> = {}) =>
    (request: AgentRequest): AgentResult =>
        extra[request.action] ??
        { settings: ok({ rateLimit: limits, ...settings }), rooms: ok(ROOMS) }[request.action] ??
        ok({});

const show = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <AgentPermissions />
        </QueryClientProvider>
    );

const saves = () =>
    shell.request.mock.calls
        .map(([request]) => request as AgentRequest)
        .filter(request => request.action === 'saveSettings');

const radio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;

describe('AgentPermissions', () => {
    beforeEach(() => {
        shell.request.mockReset();
        shell.request.mockImplementation(async (request: AgentRequest) => shell.answer(request));
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('shows the engine default as read and post on every room', async () => {
        shell.answer = engine({ tier: 'write', allowRooms: ['*'], writeRooms: ['*'] });
        show();

        expect(((await screen.findByRole('radio', { name: /^Read and post/ })) as HTMLInputElement).checked).toBe(true);
        expect(radio(/^Every room, including new ones/).checked).toBe(true);
        expect((screen.getByRole('checkbox', { name: 'Every room it may read' }) as HTMLInputElement).checked).toBe(
            true
        );
        expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('saves "Read only" with the rooms and limits it had', async () => {
        shell.answer = engine(
            { tier: 'write', allowRooms: ['*'], writeRooms: ['*'] },
            { saveSettings: ok({ tier: 'read', allowRooms: ['*'], writeRooms: ['*'], rateLimit: limits }) }
        );
        show();

        fireEvent.click(await screen.findByRole('radio', { name: /^Read only/ }));
        expect(screen.queryByText('Rooms Claude may post in')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Saved.')).toBeTruthy();
        expect(saves()).toEqual([
            {
                action: 'saveSettings',
                settings: { tier: 'read', allowRooms: ['*'], writeRooms: ['*'], perMinute: 10, perHour: 100 },
                language: 'en',
            },
        ]);
    });

    it('offers and sends only rooms Claude may read as rooms to post in', async () => {
        shell.answer = engine(
            { tier: 'write', allowRooms: ['r1'], writeRooms: ['r1', 'r2'] },
            { saveSettings: ok({ tier: 'write', allowRooms: ['r1'], writeRooms: ['r1'], rateLimit: limits }) }
        );
        show();

        await screen.findAllByRole('checkbox', { name: 'Design' });
        expect(screen.getAllByRole('checkbox', { name: 'Design' })).toHaveLength(2);
        expect(screen.getAllByRole('checkbox', { name: 'Release' })).toHaveLength(1);
        fireEvent.click(radio(/^Everything/));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(saves()).toHaveLength(1));
        expect(saves()[0]).toMatchObject({ settings: { tier: 'full', allowRooms: ['r1'], writeRooms: ['r1'] } });
    });

    it("keeps the edit and shows the shell's words when a wider access is refused", async () => {
        shell.answer = engine(
            { tier: 'read', allowRooms: ['*'] },
            { saveSettings: { ok: false, code: 'not_allowed', message: 'Kept the narrower access.' } }
        );
        show();

        fireEvent.click(await screen.findByRole('radio', { name: /^Everything/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect((await screen.findByRole('alert')).textContent).toBe('Kept the narrower access.');
        expect(radio(/^Everything/).checked).toBe(true);
    });

    it("shows the engine's words for a setting it refused", async () => {
        shell.answer = engine(
            { tier: 'read', allowRooms: ['*'] },
            { saveSettings: { ok: false, code: 'bad_params', message: 'perHour must be at least perMinute' } }
        );
        show();

        fireEvent.click(await screen.findByRole('radio', { name: /^Off/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect((await screen.findByRole('alert')).textContent).toBe('perHour must be at least perMinute');
    });

    it('does not let the three-second refresh overwrite an edit', async () => {
        vi.useFakeTimers();
        let tier = 'write';
        shell.answer = request => engine({ tier, allowRooms: ['*'] })(request);
        show();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });

        fireEvent.click(radio(/^Read only/));
        tier = 'full';
        await act(async () => {
            await vi.advanceTimersByTimeAsync(6_000);
        });

        expect(shell.request.mock.calls.filter(([request]) => request.action === 'settings').length).toBeGreaterThan(1);
        expect(radio(/^Read only/).checked).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Revert' }));
        expect(radio(/^Everything/).checked).toBe(true);
    });

    it('refuses limits outside their ranges', async () => {
        shell.answer = engine({ tier: 'read', allowRooms: ['*'] });
        show();

        fireEvent.change(await screen.findByRole('spinbutton', { name: /per minute/ }), { target: { value: '601' } });

        expect(screen.getByRole('alert').textContent).toBe('Enter whole numbers within the ranges shown.');
        expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('limits posting to the picked rooms when reading narrows from the engine default', async () => {
        shell.answer = engine(
            { tier: 'write', allowRooms: ['*'], writeRooms: ['*'] },
            { saveSettings: ok({ tier: 'read', allowRooms: ['r1'], writeRooms: ['r1'], rateLimit: limits }) }
        );
        show();

        fireEvent.click(await screen.findByRole('radio', { name: /^Read only/ }));
        fireEvent.click(radio(/^Only the rooms I pick/));
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Design' }));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(saves()).toHaveLength(1));
        expect(saves()[0]).toMatchObject({ settings: { tier: 'read', allowRooms: ['r1'], writeRooms: ['r1'] } });
    });

    it('refuses fewer posts per hour than per minute', async () => {
        shell.answer = engine({ tier: 'read', allowRooms: ['*'] });
        show();

        fireEvent.change(await screen.findByRole('spinbutton', { name: /per hour/ }), { target: { value: '5' } });

        expect(screen.getByRole('alert').textContent).toBe('Posts per hour cannot be fewer than posts per minute.');
        expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('does not ask the engine for rooms while access is off, so its log gets no refused call', async () => {
        shell.answer = engine({ tier: 'off', allowRooms: [] });
        show();

        expect(await screen.findByText('Allow reading and save to see your rooms.')).toBeTruthy();
        expect(shell.request.mock.calls.filter(([request]) => request.action === 'rooms')).toHaveLength(0);
    });

    it('says how to see the rooms when the engine will not list them', async () => {
        shell.answer = engine(
            { tier: 'read', allowRooms: ['*'] },
            { rooms: { ok: false, code: 'not_allowed', message: 'rooms_list refused' } }
        );
        show();

        fireEvent.click(await screen.findByRole('radio', { name: /Only the rooms I pick/ }));

        expect(await screen.findByText('Allow reading and save to see your rooms.')).toBeTruthy();
    });

    it('lists rooms only once Claude reads picked rooms', async () => {
        shell.answer = engine({ tier: 'read', allowRooms: ['*'] });
        show();

        fireEvent.click(await screen.findByRole('radio', { name: /Only the rooms I pick/ }));

        expect(await screen.findByRole('checkbox', { name: 'Design' })).toBeTruthy();
        fireEvent.click(radio(/Every room, including new ones/));
        expect(screen.queryByRole('checkbox', { name: 'Design' })).toBeNull();
    });

    it('names rooms without a title the way the room list does', async () => {
        useKnownChannelsStore.setState({
            byCloud: {
                c1: {
                    dm: { channelId: 'dm', placeId: 'p1', name: '', peerId: 'u9', seenAt: 1 },
                    me: { channelId: 'me', placeId: 'p1', name: '', self: true, seenAt: 1 },
                },
            },
        });
        names.byId = new Map([['u9', 'Mina']]);
        shell.answer = engine(
            { tier: 'read', allowRooms: ['r1'] },
            {
                rooms: ok([
                    { id: 'r1', title: 'Design' },
                    { id: 'dm', title: '' },
                    { id: 'me', title: '' },
                    { id: 'r9', title: '' },
                    { id: 'notes', title: '#self' },
                ]),
            }
        );
        show();

        expect(await screen.findByRole('checkbox', { name: 'Mina' })).toBeTruthy();
        expect(screen.getAllByRole('checkbox', { name: 'You' })).toHaveLength(2);
        expect(screen.getByRole('checkbox', { name: 'Untitled room' })).toBeTruthy();
    });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { AgentRequest, AgentResult } from '@chatic/host-web-desktop-shell';

type Answer = (request: AgentRequest) => AgentResult;

const shell = vi.hoisted(() => ({
    answer: null as unknown as Answer,
    request: vi.fn(),
}));
vi.mock('@chatic/host-web-desktop-shell', async importOriginal => ({
    ...(await importOriginal<object>()),
    getAgentApi: () => ({ request: shell.request }),
}));

import '../../../../i18n';

import { AgentConnection } from './AgentConnection';

const show = (open?: () => void) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <AgentConnection onOpenPermissions={open} />
        </QueryClientProvider>
    );

const ok = (value: unknown): AgentResult => ({ ok: true, value });

const serving =
    (
        claudeCode: string,
        claudeDesktop: string,
        tier = 'write',
        extra: Partial<Record<string, AgentResult>> = {}
    ): Answer =>
    request =>
        extra[request.action] ??
        {
            state: ok({ kind: 'serving' }),
            connectors: ok({ name: 'dou-engine', claudeCode, claudeDesktop, codex: 'not-registered' }),
            settings: ok({ tier, allowRooms: ['*'], rateLimit: { perMinute: 10, perHour: 100 } }),
        }[request.action] ??
        ok({});

const calls = (action: string) =>
    shell.request.mock.calls.map(([request]) => request as AgentRequest).filter(request => request.action === action);

const card = async (name: string) => within(await screen.findByRole('region', { name }));

describe('AgentConnection', () => {
    beforeEach(() => {
        shell.request.mockReset();
        shell.request.mockImplementation(async (request: AgentRequest) => shell.answer(request));
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    });

    it('says why DoU is not serving Claude and asks nothing else of the engine', async () => {
        shell.answer = request => (request.action === 'state' ? ok({ kind: 'page', reason: 'not-moved' }) : ok({}));
        show();

        expect(await screen.findByText('Claude is not available in this run')).toBeTruthy();
        expect(screen.getByText(/moves your sign-in over on the next launch/)).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
        expect(calls('connectors')).toHaveLength(0);
    });

    it('names a reason it does not know with the generic advice', async () => {
        shell.answer = () => ok({ kind: 'page', reason: 'something-new' });
        show();

        expect(await screen.findByText(/Quit and open the app again. If this keeps happening/)).toBeTruthy();
    });

    it('shows each Claude app with its status and the button that fits it', async () => {
        shell.answer = serving('not-registered', 'not-installed');
        show();

        expect(await screen.findByText('Connect an app')).toBeTruthy();
        expect((await card('Claude Code')).getByText('Installed')).toBeTruthy();
        expect((await card('Claude Code')).getByRole('button', { name: 'Connect' })).toBeTruthy();
        expect((await card('Claude Desktop')).getByText('Not on this computer')).toBeTruthy();
        expect((await card('Claude Desktop')).queryByRole('button')).toBeNull();
    });

    it('connects Claude Code, says under which name, and reads the state again', async () => {
        shell.answer = serving('not-registered', 'not-registered', 'write', {
            connect: ok({ connected: true, name: 'dou-engine' }),
        });
        show();

        fireEvent.click((await card('Claude Code')).getByRole('button', { name: 'Connect' }));

        expect(await screen.findByText('Connected as dou-engine.')).toBeTruthy();
        expect(calls('connect')).toEqual([{ action: 'connect', target: 'claude-code', language: 'en' }]);
        await waitFor(() => expect(calls('state').length).toBeGreaterThan(1));
    });

    it('asks the shell to replace another profile and shows its answer when the person keeps it', async () => {
        shell.answer = request =>
            request.action === 'connect'
                ? request.replace
                    ? { ok: false, code: 'not_allowed', message: 'Kept the other DoU connection.' }
                    : ok({ conflict: true })
                : serving('different', 'not-installed')(request);
        show();

        fireEvent.click((await card('Claude Code')).getByRole('button', { name: 'Connect' }));

        expect((await screen.findByRole('alert')).textContent).toBe('Kept the other DoU connection.');
        expect(calls('connect')).toEqual([
            { action: 'connect', target: 'claude-code', language: 'en' },
            { action: 'connect', target: 'claude-code', replace: true, language: 'en' },
        ]);
    });

    it('says a connection whose permission rules failed will ask before every read', async () => {
        shell.answer = serving('not-registered', 'not-installed', 'write', {
            connect: ok({ connected: true, name: 'dou-engine', permissionsFailed: true }),
        });
        show();

        fireEvent.click((await card('Claude Code')).getByRole('button', { name: 'Connect' }));

        expect(await screen.findByText(/could not add its permission rules/)).toBeTruthy();
    });

    it('copies the command in the shell when Claude Code is not found, without showing it', async () => {
        shell.answer = serving('not-installed', 'not-installed');
        show();

        fireEvent.click((await card('Claude Code')).getByRole('button', { name: 'Copy command' }));

        expect(await screen.findByText('Copied the command.')).toBeTruthy();
        expect(calls('copyCommand')).toHaveLength(1);
        expect(document.body.textContent).not.toMatch(/claude mcp add/);
    });

    it('disconnects a connected app', async () => {
        shell.answer = serving('registered', 'registered', 'read', { disconnect: ok({ removed: 1 }) });
        show();

        expect(await screen.findByText('Claude can use DoU')).toBeTruthy();
        expect(screen.getByText('It reads every room, new ones too, and never posts.')).toBeTruthy();
        fireEvent.click((await card('Claude Desktop')).getByRole('button', { name: 'Disconnect' }));

        expect(await screen.findByText('Disconnected.')).toBeTruthy();
        expect(calls('disconnect')).toEqual([{ action: 'disconnect', target: 'claude-desktop' }]);
    });

    it('points to permissions when Claude may see nothing', async () => {
        const open = vi.fn();
        shell.answer = serving('registered', 'not-installed', 'off');
        show(open);

        expect(await screen.findByText('Claude cannot see anything yet')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Set permissions' }));
        expect(open).toHaveBeenCalled();
    });

    it('says DoU is off when the shell cannot reach the engine, without the path it was given', async () => {
        shell.answer = () => ({ ok: false, code: 'not_running', message: '/Users/someone/engine/mcp.sock' });
        show();

        expect(await screen.findByText('DoU is off')).toBeTruthy();
        expect(document.body.textContent).not.toMatch(/Users/);
    });

    it('words any other failed read by its code', async () => {
        shell.answer = () => ({ ok: false, code: 'update_needed', message: 'unknown method dou/register/list' });
        show();

        expect(await screen.findByText('Update DoU to use this.')).toBeTruthy();
        expect(screen.queryByText('DoU is off')).toBeNull();
    });

    it.each([
        [{ allowRooms: ['*'] }, 'It reads every room and may post in any of them, asking in the chat each time.'],
        [
            { allowRooms: ['*'], writeRooms: ['*'] },
            'It reads every room and may post in any of them, asking in the chat each time.',
        ],
        [
            { allowRooms: ['*'], writeRooms: ['r1'] },
            'It reads the rooms you allowed and posts only in the ones you picked, asking each time.',
        ],
        [
            { allowRooms: ['r1'] },
            'It reads the rooms you allowed and posts only in the ones you picked, asking each time.',
        ],
    ])('says where Claude may post with %j', async (rooms, line) => {
        shell.answer = serving('registered', 'not-installed', 'write', {
            settings: ok({ tier: 'write', ...rooms, rateLimit: { perMinute: 10, perHour: 100 } }),
        });
        show();

        expect(await screen.findByText(line)).toBeTruthy();
    });

    it.each([
        [{ allowRooms: ['*'] }, 'It reads and posts in every room, and also uses mini apps and window tools.'],
        [
            { allowRooms: ['*'], writeRooms: ['r1'] },
            'It reads the rooms you allowed, posts only in the ones you picked, and also uses mini apps and window tools.',
        ],
    ])('says what everything allows with %j', async (rooms, line) => {
        shell.answer = serving('registered', 'not-installed', 'full', {
            settings: ok({ tier: 'full', ...rooms, rateLimit: { perMinute: 10, perHour: 100 } }),
        });
        show();

        expect(await screen.findByText(line)).toBeTruthy();
    });

    it('says reading is limited to the picked rooms', async () => {
        shell.answer = serving('registered', 'not-installed', 'read', {
            settings: ok({ tier: 'read', allowRooms: ['r1'], rateLimit: { perMinute: 10, perHour: 100 } }),
        });
        show();

        expect(await screen.findByText('It reads the rooms you picked and never posts.')).toBeTruthy();
    });

    it('reads the state again every three seconds only while the page is visible', async () => {
        vi.useFakeTimers();
        shell.answer = serving('registered', 'registered');
        show();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(calls('state')).toHaveLength(1);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(3_000);
        });
        expect(calls('state')).toHaveLength(2);

        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(9_000);
        });
        expect(calls('state')).toHaveLength(2);
    });

    it('connects Codex and says to start a new Codex session', async () => {
        shell.answer = serving('registered', 'not-installed', 'write', {
            connect: ok({ connected: true, name: 'dou-engine' }),
        });
        show();

        fireEvent.click((await card('Codex')).getByRole('button', { name: 'Connect' }));

        expect(await screen.findByText('Connected as dou-engine. Start a new Codex session to use it.')).toBeTruthy();
        expect(calls('connect')).toEqual([{ action: 'connect', target: 'codex', language: 'en' }]);
    });

    it('does not ask to connect an app when only Codex is connected', async () => {
        shell.answer = serving('not-registered', 'not-installed', 'write', {
            connectors: ok({
                name: 'dou-engine',
                claudeCode: 'not-registered',
                claudeDesktop: 'not-installed',
                codex: 'registered',
            }),
        });
        show();

        expect(await screen.findByText('Claude can use DoU')).toBeTruthy();
        expect(screen.queryByText('Connect an app')).toBeNull();
        expect((await card('Codex')).getByText('Connected')).toBeTruthy();
    });
});

import type { Request } from '@playwright/test';

import { registerDeviceAnswer } from '../../fixtures/guest';
import { dmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { signedInMember } from '../../fixtures/subscription';
import { roomRow } from '../../support/app';
import { expect, test } from '../../support/test';

const LIFETIME_MS = 4_000;

const lapsingAt = (answer: ReturnType<typeof registerDeviceAnswer>, at: number) => ({
    ...answer,
    Token: { ...answer.Token, credential: { ...answer.Token.credential, Expiration: new Date(at).toISOString() } },
});

test(
    'a cold start on a credential that lapsed while away renews after the handshake and replays its first membership read',
    { tag: '@chaos' },
    async ({ page, backend, chaos, evidence }) => {
        test.setTimeout(60_000);
        backend.useSocket(roomsSocket(backend, [dmRoom()]));
        signedInMember(backend);
        let away = true;
        let lapsesAt = 0;
        let refusesLapsed: (() => void) | null = null;
        const member = () => ({ ...registerDeviceAnswer(backend.deviceId), userRole: 'user' });
        const renew = () => {
            if (away) return lapsingAt(member(), lapsesAt);
            refusesLapsed?.();
            refusesLapsed = null;
            return member();
        };
        backend.useHttp({
            'POST /oauth/register-device': request => {
                backend.deviceId = (request.postDataJSON() as { deviceId: string }).deviceId;
                lapsesAt = Date.now() + LIFETIME_MS;
                return lapsingAt(member(), lapsesAt);
            },
        });
        backend.useSocket({ 'auth.refresh': renew, 'auth.switch': renew });

        const memberships: Request[] = [];
        const refusals: string[] = [];
        page.on('request', request => {
            if (request.url().includes('/memberships/0/mine')) memberships.push(request);
        });
        page.on('console', message => {
            if (message.text().includes('relay cannot carry a refresh right now')) refusals.push(message.text());
        });

        await page.goto('/');
        await expect(roomRow(page, MINA.nick)).toBeVisible();
        await expect.poll(() => Date.now() > lapsesAt + 1_000, { timeout: LIFETIME_MS + 5_000 }).toBe(true);

        chaos.latency(1_500, { socket: ['auth.update'], times: 1 });
        refusesLapsed = chaos.failHttp('GET /memberships/0/mine', { status: 403 });
        memberships.length = 0;
        away = false;
        await page.reload();

        await expect(roomRow(page, MINA.nick)).toBeVisible({ timeout: 15_000 });
        await expect.poll(() => refusesLapsed, { timeout: 15_000 }).toBeNull();
        chaos.recovered('relay credential renewed after the handshake');
        await expect
            .poll(async () => Promise.all(memberships.map(async r => (await r.response())?.status())), {
                timeout: 15_000,
            })
            .toEqual([403, 200]);
        chaos.recovered('the first membership read replayed on the renewed credential');
        expect(refusals).toEqual([]);
        await evidence.shot('home after a cold start on a lapsed credential');
    }
);

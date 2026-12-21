import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SharedModule from '../../../shared';

const env = vi.hoisted(() => ({
    checkPairing: vi.fn(),
    approvePairing: vi.fn(),
    denyPairing: vi.fn(),
}));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        connection: { RELAY_SLOT: 'relay', useSlotVerified: () => true },
        session: {
            useSessionAuth: () => ({ isAuthenticated: true }),
            useIsPairedSession: () => false,
            useSessionSelection: () => ({ selectedCloudId: 'default', selectedSiteId: null }),
            getRelaySessionUser: () => ({ userRole: 'user' }),
            classifyPairingError: () => 'unknown',
        },
        data: {
            useRuntimeRepositories: () => ({
                pairing: {
                    checkPairing: env.checkPairing,
                    approvePairing: env.approvePairing,
                    denyPairing: env.denyPairing,
                },
            }),
        },
    })
);
vi.mock('../utils/devicePairing', () => ({ canApprovePairing: () => true }));
vi.mock('../../../shared', async () => ({
    ...(await vi.importActual<typeof SharedModule>('../../../shared')),
    useCloudSessionCatalog: () => ({ clouds: [], isPendingClouds: false }),
    useClouds: () => ({ clouds: [] }),
}));

import '../../../../i18n';
import { PairingApprovePage } from './PairingApprovePage';

const NOW = 1_000_000_000;

const renderPage = () =>
    render(
        <MemoryRouter initialEntries={['/settings/pairing/approve']}>
            <Routes>
                <Route path="/settings/pairing/approve" element={<PairingApprovePage />} />
            </Routes>
        </MemoryRouter>
    );

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('PairingApprovePage expiry (desktop-web)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        vi.clearAllMocks();
        env.checkPairing.mockResolvedValue({
            pairingId: 'p-1',
            purpose: 'web',
            deviceId: 'd-1',
            client: { name: 'Chrome · macOS', platform: 'macos' },
            expiredAt: NOW - 1,
        });
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('says a request past its expiry has expired and turns approve and decline off, not another code', async () => {
        renderPage();
        await act(async () => {
            fireEvent.change(screen.getByLabelText('Code shown in the browser'), { target: { value: '07344168' } });
        });

        expect((await screen.findByTestId('pairing-remaining')).textContent).toBe(
            'This code has expired. Get a new code in the browser.'
        );
        expect(button('Approve my whole account').disabled).toBe(true);
        expect(button('Decline').disabled).toBe(true);
        expect(button('Enter another code').disabled).toBe(false);
    });
});

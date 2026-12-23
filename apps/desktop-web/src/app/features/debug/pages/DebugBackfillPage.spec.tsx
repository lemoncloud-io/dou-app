import { describe, expect, it, vi } from 'vitest';

import { render, screen } from '@testing-library/react';

const status = vi.fn();

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: { useBackfillStatus: () => status() },
    })
);

import { DebugBackfillPage } from './DebugBackfillPage';

describe('DebugBackfillPage', () => {
    it("shows today's pages and each room's ranges", () => {
        status.mockReturnValue({
            isEnabled: true,
            pagesToday: 3,
            dailyPages: 300,
            rooms: [
                { channelId: 'c1', name: 'general', lastNo: 80, floor: 1, low: 1, high: 80, isDone: true },
                { channelId: 'c2', name: 'random', lastNo: 80, floor: 1, low: null, high: null, isDone: false },
            ],
        });
        render(<DebugBackfillPage />);

        expect(screen.getByText('Server pages today: 3 / 300')).toBeTruthy();
        expect(screen.getByRole('row', { name: 'general 1–80 1–80 Done' })).toBeTruthy();
        expect(screen.getByRole('row', { name: 'random — 1–80 To do' })).toBeTruthy();
    });
});

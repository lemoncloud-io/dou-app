import '@testing-library/jest-dom';

import { render, screen } from '@testing-library/react';

import { setDebugLanguageForTests } from '../../i18n';
import { BackfillScreen } from './BackfillScreen';

const status = jest.fn();

jest.mock('@chatic/runtime-react', () => ({ runtime: { data: { useBackfillStatus: () => status() } } }));

const ROOM = { channelId: 'c1', name: 'general', lastNo: 1200, floor: 201, low: 701, high: 1200, isDone: false };

describe('BackfillScreen', () => {
    let restoreLanguage: () => void;
    beforeEach(() => {
        restoreLanguage = setDebugLanguageForTests('en');
    });
    afterEach(() => restoreLanguage());

    it("shows today's pages and each room's confirmed and target range", () => {
        status.mockReturnValue({
            isEnabled: true,
            pagesToday: 12,
            dailyPages: 300,
            rooms: [ROOM, { ...ROOM, channelId: 'c2', name: 'random', low: null, high: null }],
        });
        render(<BackfillScreen />);

        expect(screen.getByText('Server pages today: 12 / 300')).toBeInTheDocument();
        expect(screen.getByRole('row', { name: 'general 701–1200 201–1200 To do' })).toBeInTheDocument();
        expect(screen.getByRole('row', { name: 'random — 201–1200 To do' })).toBeInTheDocument();
    });

    it('says when the backfill is off and when the marks cannot be read', () => {
        status.mockReturnValue({ isEnabled: false, pagesToday: 0, dailyPages: 300, rooms: [] });
        const { rerender } = render(<BackfillScreen />);
        expect(screen.getByText(/Backfill is off/)).toBeInTheDocument();

        status.mockReturnValue(null);
        rerender(<BackfillScreen />);
        expect(screen.getByText(/cannot be read/)).toBeInTheDocument();
    });
});

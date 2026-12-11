import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import { ThreadSourceBanner } from './ThreadSourceBanner';

jest.mock('../hooks/useChannelTitle', () => ({ useChannelTitle: () => 'General' }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => (options ? `${key}|${JSON.stringify(options)}` : key),
        i18n: { language: 'en' },
    }),
}));

describe('ThreadSourceBanner', () => {
    it('names the room and the day of the subject, and opens it in the room', () => {
        const onOpenInRoom = jest.fn();
        render(<ThreadSourceBanner channel={null} rootAt={Date.UTC(2026, 11, 2, 12)} onOpenInRoom={onOpenInRoom} />);

        expect(screen.getByText(/chat\.thread\.source\|/)).toHaveTextContent('"room":"General"');
        expect(screen.getByText(/chat\.thread\.source\|/)).toHaveTextContent('"date":"December 2"');
        fireEvent.click(screen.getByRole('button', { name: 'chat.thread.openInRoom' }));
        expect(onOpenInRoom).toHaveBeenCalledTimes(1);
    });

    it('drops the day it does not know, and the button when the subject cannot be opened', () => {
        render(<ThreadSourceBanner channel={null} />);

        expect(screen.getByText(/chat\.thread\.sourceUndated/)).toBeInTheDocument();
        expect(screen.queryByRole('button')).toBeNull();
    });

    it('adds the year to a subject from another year', () => {
        render(<ThreadSourceBanner channel={null} rootAt={Date.UTC(2020, 5, 2, 12)} />);

        expect(screen.getByText(/chat\.thread\.source\|/)).toHaveTextContent('"date":"June 2, 2020"');
    });
});

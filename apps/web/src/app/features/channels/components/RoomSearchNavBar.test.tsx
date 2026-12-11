import { fireEvent, render, screen } from '@testing-library/react';

import { RoomSearchNavBar } from './RoomSearchNavBar';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => (options ? `${key}|${JSON.stringify(options)}` : key),
    }),
}));

const props = (overrides: Partial<Parameters<typeof RoomSearchNavBar>[0]> = {}) => ({
    total: 3,
    listed: 3,
    index: 1,
    hasQuery: true,
    isSearching: false,
    canGoOlder: true,
    canGoNewer: true,
    onOlder: jest.fn(),
    onNewer: jest.fn(),
    ...overrides,
});

describe('RoomSearchNavBar', () => {
    it('names a thread reply step and opens its thread', () => {
        const onOpenThread = jest.fn();
        render(<RoomSearchNavBar {...props({ isThreadReply: true, onOpenThread })} />);

        expect(screen.getByRole('status').textContent).toContain('chat.search.threadReplyStep');
        fireEvent.click(screen.getByRole('button', { name: /chat.search.openInThread/ }));
        expect(onOpenThread).toHaveBeenCalled();
    });

    it('offers no thread button on a top-level step or before the first step', () => {
        const { rerender } = render(<RoomSearchNavBar {...props({ onOpenThread: jest.fn() })} />);
        expect(screen.queryByTestId('room-search-open-thread')).toBeNull();

        rerender(<RoomSearchNavBar {...props({ index: null, isThreadReply: true, onOpenThread: jest.fn() })} />);
        expect(screen.queryByTestId('room-search-open-thread')).toBeNull();
    });

    it('slides the position in from the side it moved toward', () => {
        const { rerender } = render(<RoomSearchNavBar {...props({ index: 0 })} />);
        rerender(<RoomSearchNavBar {...props({ index: 1 })} />);
        expect(screen.getByText(/chat.search.position/).className).toContain('slide-in-from-top-2');

        rerender(<RoomSearchNavBar {...props({ index: 0 })} />);
        expect(screen.getByText(/chat.search.position/).className).toContain('slide-in-from-bottom-2');
    });
});

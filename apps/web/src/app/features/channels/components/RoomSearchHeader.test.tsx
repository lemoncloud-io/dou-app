import { fireEvent, render, screen } from '@testing-library/react';

import { RoomSearchHeader } from './RoomSearchHeader';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => (options ? `${key}|${JSON.stringify(options)}` : key),
    }),
}));

const props = (overrides: Partial<Parameters<typeof RoomSearchHeader>[0]> = {}) => ({
    query: 'deploy',
    onQueryChange: jest.fn(),
    onSubmit: jest.fn(),
    onCancel: jest.fn(),
    onSearchOtherRooms: jest.fn(),
    listCount: 0,
    onShowList: jest.fn(),
    isListOpen: false,
    ...overrides,
});

const pressBack = () => fireEvent.keyDown(document, { key: 'Escape' });

describe('RoomSearchHeader', () => {
    it('always offers the other rooms, and the list only once there are hits', () => {
        const first = props();
        const { rerender } = render(<RoomSearchHeader {...first} />);

        fireEvent.click(screen.getByRole('button', { name: /chat.search.otherRooms/ }));
        expect(first.onSearchOtherRooms).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', { name: /chat.search.showList/ })).toBeNull();

        const withHits = props({ listCount: 3 });
        rerender(<RoomSearchHeader {...withHits} />);
        fireEvent.click(screen.getByRole('button', { name: /chat.search.showList/ }));
        expect(withHits.onShowList).toHaveBeenCalledTimes(1);
    });

    it('submits on the search key', () => {
        const input = props();
        render(<RoomSearchHeader {...input} />);

        fireEvent.keyDown(screen.getByDisplayValue('deploy'), { key: 'Enter' });

        expect(input.onSubmit).toHaveBeenCalledTimes(1);
    });

    it('leaves the mode on back when it is the top layer', () => {
        const input = props();
        render(<RoomSearchHeader {...input} />);

        pressBack();

        expect(input.onCancel).toHaveBeenCalledTimes(1);
    });

    it('lets back close a sheet over it first', () => {
        const input = props();
        render(
            <>
                <RoomSearchHeader {...input} />
                <div role="dialog" data-state="open" />
            </>
        );

        pressBack();

        expect(input.onCancel).not.toHaveBeenCalled();
    });

    it('lets back close its own list first', () => {
        const input = props({ isListOpen: true });
        render(<RoomSearchHeader {...input} />);

        pressBack();

        expect(input.onCancel).not.toHaveBeenCalled();
    });
});

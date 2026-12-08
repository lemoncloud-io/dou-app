import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k),
    }),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    BottomSheet: ({ title, children, footer }: Record<string, React.ReactNode>) => (
        <div>
            <h2>{title}</h2>
            {children}
            {footer}
        </div>
    ),
}));
jest.mock('@chatic/design-system-components-mobile', () => ({
    Button: ({
        children,
        onClick,
        disabled,
    }: {
        children: React.ReactNode;
        onClick: () => void;
        disabled?: boolean;
    }) => (
        <button onClick={onClick} disabled={disabled}>
            {children}
        </button>
    ),
}));
jest.mock('./InfoHint', () => ({ InfoHint: ({ text }: { text: string }) => <span>{text}</span> }));

import { GuestCloudSaveSheet } from './GuestCloudSaveSheet';

const candidates = [
    { id: 'c1', name: 'One', checked: true },
    { id: 'c2', name: 'Two', checked: true },
    { id: 'c3', name: 'Three', checked: false },
];

describe('GuestCloudSaveSheet', () => {
    it('D1: saves the checked clouds and closes when every one is saved', async () => {
        const save = jest.fn(async (ids: readonly string[]) => ids.map(id => ({ id, outcome: 'saved' as const })));
        const onClose = jest.fn();
        render(<GuestCloudSaveSheet candidates={candidates} save={save} onClose={onClose} />);

        expect(screen.getByText('guestCloud.save.title')).toBeInTheDocument();
        await act(async () => fireEvent.click(screen.getByText('guestCloud.save.confirm')));

        expect(save).toHaveBeenCalledWith(['c1', 'c2']);
        expect(onClose).toHaveBeenCalled();
    });

    it('D2 L4: shows how many were saved, marks a blocked one and retries only the dropped one', async () => {
        const save = jest
            .fn()
            .mockResolvedValueOnce([
                { id: 'c1', outcome: 'conflict' },
                { id: 'c2', outcome: 'retry' },
            ])
            .mockResolvedValueOnce([{ id: 'c2', outcome: 'saved' }]);
        const onClose = jest.fn();
        render(<GuestCloudSaveSheet candidates={candidates} save={save} onClose={onClose} />);

        await act(async () => fireEvent.click(screen.getByText('guestCloud.save.confirm')));

        expect(screen.getByText('guestCloud.save.partial {"total":2,"done":0}')).toBeInTheDocument();
        expect(screen.getByText('guestCloud.save.row.blocked')).toBeInTheDocument();
        expect(screen.getByText('guestCloud.kind.blockedInfo')).toBeInTheDocument();

        await act(async () => fireEvent.click(screen.getByText('guestCloud.save.retry {"count":1}')));
        expect(save).toHaveBeenLastCalledWith(['c2']);
        expect(onClose).not.toHaveBeenCalled();
    });

    it('D5 L3: hides a row the server refused with 403 or 404', async () => {
        const save = jest.fn().mockResolvedValue([
            { id: 'c1', outcome: 'hidden' },
            { id: 'c2', outcome: 'saved' },
        ]);
        render(<GuestCloudSaveSheet candidates={candidates} save={save} onClose={jest.fn()} />);

        await act(async () => fireEvent.click(screen.getByText('guestCloud.save.confirm')));

        expect(screen.queryByText('One')).not.toBeInTheDocument();
        expect(screen.getByText('Two')).toBeInTheDocument();
    });
});

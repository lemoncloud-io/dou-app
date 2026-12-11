import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
    }),
}));

import { LinkCloudsScreen } from './LinkCloudsScreen';

const candidates = [
    { id: 'c1', name: 'Cloud A', checked: true },
    { id: 'c2', name: 'Cloud B', checked: true },
];

const renderScreen = (save: jest.Mock, onClose = jest.fn(), justSignedIn = true) =>
    render(<LinkCloudsScreen candidates={candidates} save={save} justSignedIn={justSignedIn} onClose={onClose} />);

describe('LinkCloudsScreen', () => {
    it('S3: lists the device clouds checked, and the move button counts them', () => {
        renderScreen(jest.fn());

        expect(screen.getByText('linkClouds.signedIn')).toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: 'linkClouds.title' })).toBeInTheDocument();
        expect(screen.getAllByText('linkClouds.row.deviceOnly')).toHaveLength(2);
        expect(screen.getByText('linkClouds.move:{"count":2}')).toBeInTheDocument();
    });

    it('S3: unchecking a cloud lowers the count and moves only the checked one', async () => {
        const save = jest.fn().mockResolvedValue([{ id: 'c2', outcome: 'saved' }]);
        renderScreen(save);

        fireEvent.click(screen.getByRole('checkbox', { name: 'linkClouds.rowLabel:{"name":"Cloud A"}' }));
        await act(async () => fireEvent.click(screen.getByText('linkClouds.move:{"count":1}')));

        expect(save).toHaveBeenCalledWith(['c2']);
    });

    it('S3: closes once every cloud moved', async () => {
        const onClose = jest.fn();
        const save = jest.fn().mockResolvedValue([
            { id: 'c1', outcome: 'saved' },
            { id: 'c2', outcome: 'saved' },
        ]);
        renderScreen(save, onClose);

        await act(async () => fireEvent.click(screen.getByText('linkClouds.move:{"count":2}')));

        expect(onClose).toHaveBeenCalled();
    });

    it('L1 L4: keeps the screen with the reason on a blocked row and retries only the dropped one', async () => {
        const save = jest.fn().mockResolvedValueOnce([
            { id: 'c1', outcome: 'conflict' },
            { id: 'c2', outcome: 'retry' },
        ]);
        renderScreen(save);

        await act(async () => fireEvent.click(screen.getByText('linkClouds.move:{"count":2}')));

        expect(screen.getByText('linkClouds.partial:{"total":2,"done":0}')).toBeInTheDocument();
        expect(screen.getByText('linkClouds.blockedReason')).toBeInTheDocument();
        expect(screen.getByText('linkClouds.row.retry')).toBeInTheDocument();
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

        save.mockResolvedValueOnce([{ id: 'c2', outcome: 'saved' }]);
        await act(async () => fireEvent.click(screen.getByText('linkClouds.retry:{"count":1}')));
        expect(save).toHaveBeenLastCalledWith(['c2']);
        expect(screen.getByText('linkClouds.row.moved')).toBeInTheDocument();
    });

    it('L3: drops a cloud the server has no record of', async () => {
        const save = jest.fn().mockResolvedValue([
            { id: 'c1', outcome: 'hidden' },
            { id: 'c2', outcome: 'saved' },
        ]);
        renderScreen(save);

        await act(async () => fireEvent.click(screen.getByText('linkClouds.move:{"count":2}')));

        expect(screen.queryByText('Cloud A')).not.toBeInTheDocument();
    });

    it('"later" closes without moving anything, and the signed-in badge shows only after a sign-in', () => {
        const onClose = jest.fn();
        const save = jest.fn();
        renderScreen(save, onClose, false);

        expect(screen.queryByText('linkClouds.signedIn')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('linkClouds.later'));

        expect(onClose).toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
    });

    it('the app back button closes the screen as an open dialog instead of moving the page beneath it', () => {
        const onClose = jest.fn();
        const save = jest.fn();
        renderScreen(save, onClose);

        expect(screen.getByTestId('link-clouds-screen')).toHaveAttribute('data-state', 'open');
        fireEvent.keyDown(document, { key: 'Escape' });

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });
});

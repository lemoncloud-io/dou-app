import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import { EditScreen, type EditScreenProps } from './EditScreen';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const props = (over: Partial<EditScreenProps> = {}): EditScreenProps => ({
    container: 'dialog',
    title: 'the-title',
    doneLabel: 'done',
    canSubmit: true,
    saving: false,
    dirty: false,
    exit: { title: 'exit-title', description: 'exit-desc', leaveLabel: 'leave', continueLabel: 'keep' },
    onSubmit: jest.fn(),
    onLeave: jest.fn(),
    children: <p>body</p>,
    ...over,
});

const done = () => screen.getByText('done').closest('button') as HTMLButtonElement;
const back = () => screen.getByRole('button', { name: 'common.back' });

describe.each(['dialog', 'page'] as const)('EditScreen in a %s', container => {
    it('keeps done off until there is a valid change, then submits', () => {
        const onSubmit = jest.fn();
        const { rerender } = render(<EditScreen {...props({ container, canSubmit: false, onSubmit })} />);
        expect(done()).toBeDisabled();

        rerender(<EditScreen {...props({ container, onSubmit })} />);
        fireEvent.click(done());
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('shows done as busy and locks back while saving', () => {
        const onLeave = jest.fn();
        render(<EditScreen {...props({ container, saving: true, onLeave })} />);

        expect(done()).toBeDisabled();
        expect(done()).toHaveAttribute('aria-busy', 'true');
        fireEvent.click(back());
        expect(onLeave).not.toHaveBeenCalled();
    });

    it('leaves straight away with nothing changed', () => {
        const onLeave = jest.fn();
        render(<EditScreen {...props({ container, onLeave })} />);

        fireEvent.click(back());

        expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it('asks before leaving with a change, and leaves on confirm', async () => {
        const onLeave = jest.fn();
        render(<EditScreen {...props({ container, dirty: true, onLeave })} />);

        fireEvent.click(back());
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
        expect(onLeave).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'leave' }));
        expect(onLeave).toHaveBeenCalledTimes(1);
    });
});

import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { StepFlowDialog, type StepFlowDialogProps, type StepFlowStep } from './StepFlowDialog';

let mockKeyboardOpen = false;
jest.mock('../hooks/useKeyboardOpen', () => ({ useKeyboardOpen: () => mockKeyboardOpen }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: { step?: number; total?: number }) => (o?.total ? `${o.step}/${o.total}` : k),
    }),
}));

const step = (over: Partial<StepFlowStep> = {}): StepFlowStep => ({
    key: 'name',
    order: 1,
    heading: 'the-heading',
    primary: { label: 'go', onClick: jest.fn() },
    ...over,
});

const props = (over: Partial<StepFlowDialogProps> = {}): StepFlowDialogProps => ({
    open: true,
    title: 'flow',
    step: step(),
    closeLabel: 'close',
    exit: { title: 'exit-title', description: 'exit-desc', leaveLabel: 'leave', continueLabel: 'keep' },
    onExit: jest.fn(),
    ...over,
});

const primary = () => screen.getByRole('button', { name: 'go' });
const stepBox = () => document.querySelector('[data-step]') as HTMLElement;

beforeEach(() => {
    mockKeyboardOpen = false;
});

describe('StepFlowDialog', () => {
    it('shows the step count over a progress bar, and neither on a step without progress', () => {
        const { rerender } = render(
            <StepFlowDialog {...props({ step: step({ progress: { index: 2, total: 3 } }) })} />
        );

        expect(screen.getByText('2/3')).toBeInTheDocument();
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');

        rerender(<StepFlowDialog {...props()} />);
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('turns the primary button off when the step says so', () => {
        render(
            <StepFlowDialog
                {...props({ step: step({ primary: { label: 'go', onClick: jest.fn(), disabled: true } }) })}
            />
        );

        expect(primary()).toBeDisabled();
    });

    it('locks the primary button, back and the secondary action while a request is out', () => {
        const onBack = jest.fn();
        const later = jest.fn();
        render(
            <StepFlowDialog
                {...props({ busy: true, step: step({ onBack, secondary: { label: 'later', onClick: later } }) })}
            />
        );

        screen.getAllByRole('button').forEach(button => expect(button).toBeDisabled());
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));
        fireEvent.click(screen.getByRole('button', { name: 'later' }));
        expect(onBack).not.toHaveBeenCalled();
        expect(later).not.toHaveBeenCalled();
    });

    it('closes straight away when nothing was entered', () => {
        const onExit = jest.fn();
        render(<StepFlowDialog {...props({ onExit })} />);

        fireEvent.click(screen.getByRole('button', { name: 'close' }));

        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('asks before closing once something was entered, and leaves on confirm', async () => {
        const onExit = jest.fn();
        render(<StepFlowDialog {...props({ onExit, dirty: true })} />);

        fireEvent.click(screen.getByRole('button', { name: 'close' }));
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
        expect(onExit).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'leave' }));
        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('offers back instead of close on a later step, and no way out when not closable', () => {
        const onBack = jest.fn();
        const { rerender } = render(<StepFlowDialog {...props({ step: step({ onBack }) })} />);

        expect(screen.queryByRole('button', { name: 'close' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));
        expect(onBack).toHaveBeenCalledTimes(1);

        rerender(<StepFlowDialog {...props({ closable: false })} />);
        expect(screen.queryByRole('button', { name: 'close' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'common.back' })).not.toBeInTheDocument();
    });

    it('slides the next step in from the side it comes from, and not at all under reduced motion', () => {
        const { rerender } = render(<StepFlowDialog {...props()} />);
        expect(stepBox()).not.toHaveClass('animate-in');

        rerender(<StepFlowDialog {...props({ step: step({ key: 'detail', order: 2 }) })} />);
        expect(stepBox()).toHaveClass('slide-in-from-right-8', 'duration-base', 'motion-reduce:animate-none');

        rerender(<StepFlowDialog {...props()} />);
        expect(stepBox()).toHaveClass('slide-in-from-left-8', 'motion-reduce:animate-none');
    });

    it('shows a notice above the button', () => {
        render(<StepFlowDialog {...props({ notice: { variant: 'error', message: 'it failed' } })} />);

        expect(screen.getByText('it failed')).toBeInTheDocument();
    });

    it('floats the primary button with no panel while the keyboard is up', () => {
        mockKeyboardOpen = true;
        render(<StepFlowDialog {...props()} />);

        expect(primary().parentElement).toHaveClass('bg-transparent', 'before:hidden');
        expect(primary().parentElement?.parentElement).toHaveClass('absolute');
    });

    it('holds the secondary button too, so a second tap on later does not answer the next step', () => {
        jest.useFakeTimers();
        const later = jest.fn();
        render(<StepFlowDialog {...props({ step: step({ secondary: { label: 'later', onClick: later } }) })} />);

        fireEvent.click(screen.getByRole('button', { name: 'later' }));
        fireEvent.click(screen.getByRole('button', { name: 'later' }));
        expect(later).toHaveBeenCalledTimes(1);

        act(() => {
            jest.advanceTimersByTime(300);
        });
        fireEvent.click(screen.getByRole('button', { name: 'later' }));
        expect(later).toHaveBeenCalledTimes(2);
        jest.useRealTimers();
    });

    it('holds the main button briefly after a press, so a second tap cannot land on the next step', () => {
        jest.useFakeTimers();
        const onClick = jest.fn();
        render(
            <StepFlowDialog
                open
                title="title"
                closeLabel="close"
                onExit={jest.fn()}
                step={{ key: 'one', order: 1, heading: 'heading', primary: { label: 'next', onClick } }}
            />
        );

        const main = screen.getByRole('button', { name: 'next' });
        fireEvent.click(main);
        expect(main).toBeDisabled();
        fireEvent.click(main);
        expect(onClick).toHaveBeenCalledTimes(1);

        act(() => {
            jest.advanceTimersByTime(300);
        });
        expect(main).toBeEnabled();
        jest.useRealTimers();
    });
});

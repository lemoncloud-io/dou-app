import { fireEvent, render, screen } from '@testing-library/react';

import { SectionHeader } from './SectionHeader';

describe('SectionHeader', () => {
    it('renders the title', () => {
        render(<SectionHeader title="Place" />);

        expect(screen.getByText('Place')).toBeInTheDocument();
    });

    it('renders the count when provided (including 0)', () => {
        render(<SectionHeader title="Chat" count={0} />);

        expect(screen.getByText('0')).toBeInTheDocument();
    });

    it('renders right-aligned actions', () => {
        render(<SectionHeader title="Chat" actions={<button>add</button>} />);

        expect(screen.getByRole('button', { name: 'add' })).toBeInTheDocument();
    });

    it('fires onClick from a button named by the title', () => {
        const onClick = jest.fn();
        render(<SectionHeader title="Chat" count={3} onClick={onClick} />);

        fireEvent.click(screen.getByRole('button', { name: 'Chat 3' }));
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('reports expanded on the title button', () => {
        render(<SectionHeader title="Chat" onClick={jest.fn()} expanded={false} />);

        expect(screen.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('renders no button when there is no onClick', () => {
        render(<SectionHeader title="Chat" />);

        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('does not fire onClick for clicks inside actions', () => {
        const onClick = jest.fn();
        render(<SectionHeader title="Chat" onClick={onClick} actions={<button>add</button>} />);

        fireEvent.click(screen.getByRole('button', { name: 'add' }));
        expect(onClick).not.toHaveBeenCalled();
    });
});

import { fireEvent, render, screen } from '@testing-library/react';

import { ListRow } from './ListRow';

describe('ListRow', () => {
    it('renders title, subtitle and slots', () => {
        render(
            <ListRow leading={<span>AV</span>} title="<친구 이름>" subtitle="나와의 채팅" trailing={<span>›</span>} />
        );
        expect(screen.getByText('<친구 이름>')).toBeInTheDocument();
        expect(screen.getByText('나와의 채팅')).toBeInTheDocument();
        expect(screen.getByText('AV')).toBeInTheDocument();
        expect(screen.getByText('›')).toBeInTheDocument();
    });

    it('is a button and fires onClick when clickable', () => {
        const onClick = jest.fn();
        render(<ListRow title="방 삭제" destructive onClick={onClick} />);
        const row = screen.getByRole('button', { name: '방 삭제' });
        fireEvent.click(row);
        expect(onClick).toHaveBeenCalledTimes(1);
        expect(row.querySelector('.text-destructive')).toBeTruthy();
    });

    it('leads the subtitle with its glyph, in the subtitle tone, on the same line', () => {
        render(<ListRow title="Room" subtitle="half a thought" subtitleIcon={<svg role="img" aria-label="Draft" />} />);

        const icon = screen.getByRole('img', { name: 'Draft' });
        expect(icon.closest('[data-slot="subtitle-icon"]')?.parentElement).toHaveTextContent('half a thought');
        expect(icon.closest('[data-slot="subtitle-icon"]')?.parentElement).toHaveClass('text-muted-foreground');
    });

    it('shows the glyph alone when there is no subtitle', () => {
        render(<ListRow title="Room" subtitleIcon={<svg role="img" aria-label="Draft" />} />);

        expect(screen.getByRole('img', { name: 'Draft' })).toBeInTheDocument();
    });

    it('truncates the subtitle by default and wraps it when asked', () => {
        const { rerender } = render(<ListRow title="Row" subtitle="a long hint" />);
        expect(screen.getByText('a long hint')).toHaveClass('truncate');

        rerender(<ListRow title="Row" subtitle="a long hint" wrapSubtitle />);
        expect(screen.getByText('a long hint')).not.toHaveClass('truncate');
        expect(screen.getByText('a long hint')).toHaveClass('break-keep');
    });

    it('is not a button without onClick', () => {
        render(<ListRow title="대화방 알림" trailing={<input type="checkbox" />} />);
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
});

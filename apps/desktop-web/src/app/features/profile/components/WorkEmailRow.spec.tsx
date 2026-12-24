import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const workEmail = vi.hoisted(() => ({ current: { status: 'ready', email: '', save: vi.fn(), retry: vi.fn() } }));
vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: { useMyWorkEmail: () => workEmail.current as never },
    })
);

import '../../../../i18n';
import { WorkEmailRow } from './WorkEmailRow';

const register = () => screen.queryByRole('button', { name: 'Add a work email' });
const copy = () => screen.queryByRole('button', { name: 'Copy work email' });

describe('WorkEmailRow', () => {
    beforeEach(() => {
        workEmail.current = { status: 'ready', email: '', save: vi.fn(), retry: vi.fn() };
    });

    it('offers to register one, then the address and its copy, with only one of the two reachable', () => {
        const onRegister = vi.fn();
        const { rerender } = render(<WorkEmailRow onRegister={onRegister} />);
        expect(copy()).toBeNull();
        fireEvent.click(register() as HTMLElement);
        expect(onRegister).toHaveBeenCalledTimes(1);

        workEmail.current = { ...workEmail.current, email: 'kim@company.com' };
        rerender(<WorkEmailRow onRegister={onRegister} />);
        expect(register()).toBeNull();
        expect(copy()).toBeTruthy();
        expect(screen.getByText('kim@company.com')).toBeTruthy();
    });

    it('reads again after a failure', () => {
        workEmail.current = { ...workEmail.current, status: 'error' };
        render(<WorkEmailRow onRegister={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(workEmail.current.retry).toHaveBeenCalledTimes(1);
    });

    it('leaves no trace where the server has no work email', () => {
        workEmail.current = { ...workEmail.current, status: 'unavailable' };
        expect(render(<WorkEmailRow onRegister={vi.fn()} />).container.innerHTML).toBe('');
    });
});

import { act } from 'react';

import { fireEvent, screen } from '@testing-library/react';

import { showSessionOwnerUnsettled } from './sessionOwnerUnsettled';

describe('showSessionOwnerUnsettled', () => {
    it('renders the error screen whose action asks the shell again by reloading', async () => {
        const root = document.createElement('div');
        document.body.appendChild(root);
        const reload = vi.fn();
        await act(async () => showSessionOwnerUnsettled(root, reload));
        fireEvent.click(await screen.findByRole('button'));
        expect(reload).toHaveBeenCalledTimes(1);
        root.remove();
    });
});

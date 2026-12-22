import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { DomainChannel } from '@chatic/runtime-react';

vi.mock('../../channels', async importOriginal => ({
    ...(await importOriginal<object>()),
    ChannelActionDialogs: () => null,
    useChannelSettingsStore: (select: (s: { open: () => void }) => unknown) => select({ open: vi.fn() }),
}));

import '../../../../i18n';
import type { useChannelActions } from '../../channels';
import { ChannelHeaderMenu } from './ChannelHeaderMenu';

const openMenu = (ownerId: string) => {
    const openDialog = vi.fn();
    const actions = { openDialog } as unknown as ReturnType<typeof useChannelActions>;
    render(
        <ChannelHeaderMenu
            channel={{ id: 'C1', name: 'general', stereo: 'public', ownerId } as DomainChannel}
            myUid="me"
            actions={actions}
        />
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'More' }), { key: 'Enter' });
    return openDialog;
};

describe('ChannelHeaderMenu description', () => {
    it('lists Edit description under Rename for the owner', () => {
        const openDialog = openMenu('me');

        const items = screen.getAllByRole('menuitem').map(item => item.textContent);
        expect(items.indexOf('Edit description')).toBe(items.indexOf('Rename') + 1);

        fireEvent.click(screen.getByRole('menuitem', { name: 'Edit description' }));
        expect(openDialog).toHaveBeenCalledWith('description');
    });

    it('hides it from a member', () => {
        openMenu('someone');

        expect(screen.queryByRole('menuitem', { name: 'Edit description' })).toBeNull();
    });
});

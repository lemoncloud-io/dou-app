import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import '../../../../i18n';
import { ChannelIntro } from './ChannelIntro';

const renderIntro = (props: Partial<Parameters<typeof ChannelIntro>[0]>) =>
    render(<ChannelIntro kind="channel" name="general" isFavorite={false} onToggleFavorite={vi.fn()} {...props} />);

describe('ChannelIntro description', () => {
    it('offers to add a description when there is none and the viewer may', () => {
        const onAddDescription = vi.fn();
        renderIntro({ onAddDescription });

        fireEvent.click(screen.getByRole('button', { name: 'Add description' }));
        expect(onAddDescription).toHaveBeenCalled();
    });

    it('shows no add button without the handler (not the owner)', () => {
        renderIntro({});
        expect(screen.queryByRole('button', { name: 'Add description' })).toBeNull();
    });

    it('shows the description instead of the add button once there is one', () => {
        renderIntro({ description: 'about us', onAddDescription: vi.fn() });

        expect(screen.getByText('about us')).toBeDefined();
        expect(screen.queryByRole('button', { name: 'Add description' })).toBeNull();
    });
});

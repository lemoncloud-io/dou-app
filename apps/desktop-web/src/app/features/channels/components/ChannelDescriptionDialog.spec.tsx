import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SharedModule from '../../../shared';

const updateChannel = vi.hoisted(() => vi.fn());
vi.mock('../../../shared', async () => ({
    ...(await vi.importActual<typeof SharedModule>('../../../shared')),
    useDesktopChannelMutations: () => ({ updateChannel, isMutating: false }),
    toastFailure: vi.fn(),
}));
vi.mock('@chatic/logger', () => ({
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import i18n from '../../../../i18n';
import { ChannelDescriptionDialog } from './ChannelDescriptionDialog';

const renderDialog = (currentDesc = '') =>
    render(<ChannelDescriptionDialog open onOpenChange={vi.fn()} channelId="c-1" currentDesc={currentDesc} />);

const field = () => screen.getByRole('textbox', { name: i18n.t('channels.description.label') });
const save = () => screen.getByRole('button', { name: i18n.t('channels.description.submit') }) as HTMLButtonElement;

describe('ChannelDescriptionDialog', () => {
    beforeAll(() => i18n.changeLanguage('ko'));
    beforeEach(() => {
        updateChannel.mockReset();
        updateChannel.mockResolvedValue({});
    });

    it('is named by its title', () => {
        renderDialog();
        expect(screen.getByRole('dialog', { name: '채널 소개' })).toBeTruthy();
    });

    it('keeps save off until the text changes', () => {
        renderDialog('hello');
        expect(save().disabled).toBe(true);

        fireEvent.change(field(), { target: { value: '  hello  ' } });
        expect(save().disabled).toBe(true);

        fireEvent.change(field(), { target: { value: 'hello there' } });
        expect(save().disabled).toBe(false);
    });

    it('sends desc trimmed at the ends with its line breaks', async () => {
        renderDialog();
        fireEvent.change(field(), { target: { value: '  first line\nsecond line \n' } });
        fireEvent.click(save());

        await waitFor(() =>
            expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c-1', desc: 'first line\nsecond line' })
        );
    });

    it('clears the description with an empty string', async () => {
        renderDialog('old text');
        fireEvent.change(field(), { target: { value: '   ' } });
        fireEvent.click(save());

        await waitFor(() => expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c-1', desc: '' }));
    });

    it('caps the field at 250 characters', () => {
        renderDialog();
        expect(field().getAttribute('maxLength')).toBe('250');
    });

    it('shows the channel action failure text', async () => {
        updateChannel.mockRejectedValueOnce(new Error('403 NOT ALLOWED'));
        renderDialog();
        fireEvent.change(field(), { target: { value: 'new' } });
        fireEvent.click(save());

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toBe(i18n.t('errors.notAllowed'));
    });
});

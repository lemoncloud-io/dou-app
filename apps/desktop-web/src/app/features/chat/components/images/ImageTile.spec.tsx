import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '@chatic/design-system-primitives';

import '../../../../../i18n';

import { ImageTile } from './ImageTile';

const wrapper = ({ children }: { children: ReactNode }) => <TooltipProvider>{children}</TooltipProvider>;

const renderTile = (props: Partial<Parameters<typeof ImageTile>[0]> = {}) => {
    const handlers = { onOpen: vi.fn(), onDownload: vi.fn(), onCopy: vi.fn() };
    render(<ImageTile image={{ id: 'i1', name: 'a.png', url: 'blob:a' }} {...handlers} {...props} />, { wrapper });
    return handlers;
};

const openMore = () => {
    const trigger = screen.getByRole('button', { name: 'More actions' });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.keyDown(trigger, { key: 'Enter' });
};

describe('ImageTile', () => {
    afterEach(cleanup);

    it('keeps an uploading tile focusable and says it is uploading', () => {
        const { onOpen } = renderTile({ image: { id: 'i1', name: 'a.png', url: 'blob:a', isUploading: true } });
        const tile = screen.getByRole('button', { name: 'Uploading a.png' });
        expect(tile.hasAttribute('disabled')).toBe(false);
        expect(tile.getAttribute('aria-disabled')).toBe('true');
        fireEvent.click(tile);
        expect(onOpen).not.toHaveBeenCalled();
    });

    it('draws how far an upload has gone, and spins until that is known', () => {
        const image = { id: 'i1', name: 'a.png', url: 'blob:a', isUploading: true };
        renderTile({ image, progress: 0.4 });
        expect(document.querySelector('[data-upload-ring]')).not.toBeNull();
        expect(screen.getByText('40%')).toBeTruthy();
        cleanup();
        renderTile({ image });
        expect(document.querySelector('[data-upload-ring]')).toBeNull();
        expect(document.querySelector('.animate-spin')).not.toBeNull();
    });

    it('keeps the sent preview under the server image, and drops it when the tile fails', () => {
        const image = { id: 'i1', name: 'a.png', url: 'https://s/o' };
        renderTile({ image, sentPreview: 'blob:sent' });
        expect([...document.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([
            'blob:sent',
            'https://s/o',
        ]);
        fireEvent.load(document.querySelector('img[src="https://s/o"]') as Element);
        expect(document.querySelector('[data-sent-preview]')).toBeNull();
        cleanup();
        renderTile({ image: { ...image, isFailed: true }, sentPreview: 'blob:sent' });
        expect(document.querySelector('img')).toBeNull();
    });

    it('copies from the More menu', async () => {
        const { onCopy } = renderTile();
        openMore();
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy image' }));
        expect(onCopy).toHaveBeenCalledTimes(1);
    });

    it('offers delete only when the reader may delete', async () => {
        renderTile();
        openMore();
        await screen.findByRole('menuitem', { name: 'Copy image' });
        expect(screen.queryByRole('menuitem', { name: 'Delete file' })).toBeNull();
    });

    it('keeps a failed tile focusable and says it failed', () => {
        const { onOpen } = renderTile({ image: { id: 'i1', name: 'a.png', url: '', isFailed: true } });
        const tile = screen.getByRole('button', { name: "This image couldn't be loaded" });
        expect(tile.hasAttribute('disabled')).toBe(false);
        fireEvent.click(tile);
        expect(onOpen).not.toHaveBeenCalled();
    });
});

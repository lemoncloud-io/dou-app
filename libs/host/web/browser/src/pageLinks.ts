import type { LinksPort } from '@chatic/ports';

export const pageLinks: Pick<LinksPort, 'openUrl' | 'copyText' | 'imageClipboard'> = {
    openUrl: url => {
        window.open(url, '_blank', 'noopener,noreferrer');
    },
    copyText: async text => {
        if (!navigator.clipboard?.writeText) {
            throw new Error('Clipboard API is not available.');
        }
        await navigator.clipboard.writeText(text);
        return true;
    },
    imageClipboard: {
        write: async png => {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': png as Blob })]);
        },
    },
};

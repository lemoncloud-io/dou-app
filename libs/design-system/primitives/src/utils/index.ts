import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
    extend: {
        theme: { borderRadius: ['tile', 'bubble', 'panel'] },
        classGroups: {
            shadow: [{ shadow: ['soft', 'float', 'raised', 'dock', 'popup'] }],
            z: [{ z: ['raised', 'float', 'overlay', 'drawer', 'toast', 'popover', 'alert'] }],
            duration: [{ duration: ['fast', 'base', 'slow'] }],
            ease: [{ ease: ['standard', 'emphasized', 'spring', 'sheet'] }],
            animate: [
                {
                    animate: [
                        'fade-in',
                        'fade-out',
                        'slide-in-from-top',
                        'slide-in-from-bottom',
                        'slide-out-to-top',
                        'slide-out-to-right',
                        'toast-in',
                        'toast-out',
                        'snackbar-in',
                        'snackbar-out',
                    ],
                },
            ],
            'font-size': [
                {
                    text: [
                        'display',
                        'headline',
                        'title',
                        'heading',
                        'lead',
                        'body',
                        'callout',
                        'footnote',
                        'caption',
                        'micro',
                        'tiny',
                        'nano',
                        'overline',
                    ],
                },
            ],
        },
    },
});

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

import { Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { IconButton } from '@chatic/design-system-components-mobile';

import { LiveQrOpenError, LiveQrScanner, type LiveQrOpenFailure } from '../lib/liveQrScanner';

const NOT_OURS_NOTE_MS = 2000;

interface QrScannerSheetProps {
    onCode: (code: string) => void;
    onClose: () => void;
    onUnavailable: (reason: LiveQrOpenFailure) => void;
}

export const QrScannerSheet = ({ onCode, onClose, onUnavailable }: QrScannerSheetProps) => {
    const { t } = useTranslation();
    const videoRef = useRef<HTMLVideoElement>(null);
    const [ready, setReady] = useState(false);
    const [notOurs, setNotOurs] = useState(false);
    const callbacks = useRef({ onCode, onClose, onUnavailable });
    callbacks.current = { onCode, onClose, onUnavailable };

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        const scanner = new LiveQrScanner();
        let active = true;
        let noteTimer: ReturnType<typeof setTimeout> | undefined;

        scanner
            .start(video, {
                onCode: code => active && callbacks.current.onCode(code),
                onNotOurs: () => {
                    setNotOurs(true);
                    clearTimeout(noteTimer);
                    noteTimer = setTimeout(() => setNotOurs(false), NOT_OURS_NOTE_MS);
                },
            })
            .then(() => active && setReady(true))
            .catch((error: unknown) => {
                if (!active) return;
                const reason = error instanceof LiveQrOpenError ? error.reason : 'failed';
                logger.warn('auth.pairing_scanner_failed', 'The QR scanner could not open the camera', {
                    error,
                    data: { reason },
                });
                callbacks.current.onUnavailable(reason);
            });

        const onVisibility = () => document.hidden && callbacks.current.onClose();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            active = false;
            scanner.stop();
            clearTimeout(noteTimer);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, []);

    return createPortal(
        <div
            className="fixed inset-0 z-[200] flex flex-col bg-black pt-safe-top pb-safe-bottom text-white"
            role="dialog"
            aria-modal="true"
            aria-label={t('pairing.approve.scan')}
            data-testid="pairing-qr-scanner"
        >
            <div className="flex justify-end px-3 py-2">
                <IconButton
                    onClick={() => callbacks.current.onClose()}
                    data-testid="pairing-qr-scanner-close"
                    label={t('common.close')}
                    icon={<X size={24} aria-hidden />}
                    size={40}
                    className="text-current"
                />
            </div>
            <div className="relative flex-1 overflow-hidden">
                <video
                    aria-hidden="true"
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="aspect-square w-[64%] max-w-[280px] rounded-3xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
                {!ready && (
                    <Loader2
                        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 animate-spin"
                        size={28}
                        aria-hidden
                    />
                )}
            </div>
            <p
                className="px-6 py-5 text-center text-callout leading-[1.5]"
                role="status"
                data-testid="pairing-qr-scanner-note"
            >
                {notOurs ? t('pairing.approve.scanNotOurs') : t('pairing.approve.scanHint')}
            </p>
        </div>,
        document.body
    );
};

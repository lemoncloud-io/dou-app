import { afterEach, describe, expect, it, vi } from 'vitest';

import engineCode from 'mermaid/dist/mermaid.min.js?raw';

import {
    DIAGRAM_FRAME_READY_TIMEOUT_MS,
    DIAGRAM_RENDER_TIMEOUT_MS,
    mermaidFrameDocument,
    openMermaidFrame,
} from './mermaidFrame';

const frameOf = async (): Promise<HTMLIFrameElement> => {
    await vi.waitFor(() => expect(document.querySelector('iframe')).not.toBeNull());
    return document.querySelector('iframe') as HTMLIFrameElement;
};

const reply = (frame: HTMLIFrameElement, data: unknown, source: MessageEventSource | null = frame.contentWindow) =>
    window.dispatchEvent(new MessageEvent('message', { data, source }));

const opened = async () => {
    const opening = openMermaidFrame();
    const frame = await frameOf();
    const sent = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    reply(frame, { ready: true });
    return { renderer: await opening, frame, sent };
};

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

describe('mermaidFrameDocument', () => {
    it('keeps the real Mermaid bundle and the frame script as two scripts under a policy that loads nothing', () => {
        const page = new DOMParser().parseFromString(mermaidFrameDocument(engineCode), 'text/html');
        const scripts = page.querySelectorAll('script');
        expect(scripts).toHaveLength(2);
        expect(scripts[1].textContent).toContain("parent.postMessage({ ready: true }, '*')");
        const policy = page.head.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content');
        expect(policy).toContain("default-src 'none'");
        expect(policy).toContain('img-src data:');
        expect(policy).not.toMatch(/https?:|\*/);
    });
});

describe('openMermaidFrame', () => {
    it('runs Mermaid in a hidden frame that may run scripts and nothing else', async () => {
        const { frame } = await opened();
        expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
        expect(frame.getAttribute('aria-hidden')).toBe('true');
    });

    it('answers a render from the frame, and ignores a message from anywhere else', async () => {
        const { renderer, frame, sent } = await opened();
        const drawing = renderer.render('graph TD; a');
        expect(sent).toHaveBeenCalledWith({ id: 1, source: 'graph TD; a' }, '*');
        reply(frame, { id: 1, svg: '<svg>forged</svg>' }, window);
        reply(frame, { id: 1, svg: '<svg>real</svg>' });
        await expect(drawing).resolves.toBe('<svg>real</svg>');
    });

    it('rejects a render the frame could not draw', async () => {
        const { renderer, frame } = await opened();
        const drawing = renderer.render('nonsense');
        reply(frame, { id: 1, error: 'Parse error' });
        await expect(drawing).rejects.toThrow('Parse error');
    });

    it('removes the frame and rejects what is pending once disposed, and every render after', async () => {
        const { renderer, frame } = await opened();
        const drawing = renderer.render('graph TD; a');
        renderer.dispose();
        await expect(drawing).rejects.toThrow();
        await expect(renderer.render('graph TD; b')).rejects.toThrow();
        expect(frame.isConnected).toBe(false);
    });

    it('closes the frame when a diagram takes too long', async () => {
        const { renderer, frame } = await opened();
        vi.useFakeTimers();
        const drawing = renderer.render('graph TD; a');
        const later = renderer.render('graph TD; b');
        vi.advanceTimersByTime(DIAGRAM_RENDER_TIMEOUT_MS);
        await expect(drawing).rejects.toThrow('too long');
        await expect(later).rejects.toThrow();
        expect(frame.isConnected).toBe(false);
    });

    it('gives up and removes the frame when it never says it is ready', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const opening = openMermaidFrame();
        const frame = await frameOf();
        vi.advanceTimersByTime(DIAGRAM_FRAME_READY_TIMEOUT_MS);
        await expect(opening).rejects.toThrow();
        expect(frame.isConnected).toBe(false);
    });

    it('removes a frame still starting when the preview closes', async () => {
        const controller = new AbortController();
        const opening = openMermaidFrame(controller.signal);
        const frame = await frameOf();
        controller.abort();
        await expect(opening).rejects.toThrow();
        expect(frame.isConnected).toBe(false);
    });
});

import type { DiagramRenderer } from './diagramPreview';

export const DIAGRAM_FRAME_READY_TIMEOUT_MS = 15_000;

export const DIAGRAM_RENDER_TIMEOUT_MS = 10_000;

const FRAME_POLICY =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";

const FRAME_SCRIPT = `
mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'default', suppressErrorRendering: true });
let drawn = 0;
addEventListener('message', async event => {
    if (event.source !== parent || !event.data || typeof event.data.source !== 'string') return;
    const id = event.data.id;
    try {
        drawn += 1;
        const { svg } = await mermaid.render('diagram-' + drawn, event.data.source);
        parent.postMessage({ id, svg }, '*');
    } catch (error) {
        parent.postMessage({ id, error: String((error && error.message) || error) }, '*');
    }
});
parent.postMessage({ ready: true }, '*');
`;

interface FrameReply {
    ready?: boolean;
    id?: number;
    svg?: string;
    error?: string;
}

interface Job {
    resolve: (svg: string) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}

let engine: Promise<string> | undefined;
const loadEngine = () =>
    (engine ??= import('mermaid/dist/mermaid.min.js?raw').then(
        module => module.default.replace(/<\/script/gi, '<\\/script'),
        error => {
            engine = undefined;
            throw error;
        }
    ));

export const mermaidFrameDocument = (engineCode: string): string =>
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FRAME_POLICY}"></head>` +
    `<body><script>${engineCode}</script><script>${FRAME_SCRIPT}</script></body></html>`;

export const openMermaidFrame = async (signal?: AbortSignal): Promise<DiagramRenderer> => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText =
        'position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0;visibility:hidden;pointer-events:none';
    const engineCode = await loadEngine();
    if (signal?.aborted) throw new Error('The preview closed.');
    frame.srcdoc = mermaidFrameDocument(engineCode);

    const jobs = new Map<number, Job>();
    let closed = false;
    let onReady: () => void = () => undefined;
    let onReadyFailed: (error: Error) => void = () => undefined;
    const ready = new Promise<void>((resolve, reject) => {
        onReady = resolve;
        onReadyFailed = reject;
    });

    const dispose = () => {
        if (closed) return;
        closed = true;
        window.removeEventListener('message', onMessage);
        frame.remove();
        clearTimeout(readyTimer);
        onReadyFailed(new Error('The diagram frame closed.'));
        for (const job of jobs.values()) {
            clearTimeout(job.timer);
            job.reject(new Error('The diagram frame closed.'));
        }
        jobs.clear();
    };

    const onMessage = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow) return;
        const reply = event.data as FrameReply | null;
        if (reply?.ready) {
            onReady();
            return;
        }
        const job = reply?.id === undefined ? undefined : jobs.get(reply.id);
        if (!reply || !job || reply.id === undefined) return;
        jobs.delete(reply.id);
        clearTimeout(job.timer);
        if (typeof reply.svg === 'string') job.resolve(reply.svg);
        else job.reject(new Error(reply.error ?? 'The diagram did not draw.'));
    };

    const readyTimer = setTimeout(() => dispose(), DIAGRAM_FRAME_READY_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    signal?.addEventListener('abort', dispose, { once: true });
    document.body.appendChild(frame);
    try {
        await ready;
    } finally {
        clearTimeout(readyTimer);
        signal?.removeEventListener('abort', dispose);
    }

    let next = 0;
    const render = (source: string) =>
        new Promise<string>((resolve, reject) => {
            if (closed) {
                reject(new Error('The diagram frame closed.'));
                return;
            }
            next += 1;
            const id = next;
            const timer = setTimeout(() => {
                jobs.delete(id);
                reject(new Error('The diagram took too long.'));
                dispose();
            }, DIAGRAM_RENDER_TIMEOUT_MS);
            jobs.set(id, { resolve, reject, timer });
            frame.contentWindow?.postMessage({ id, source }, '*');
        });

    return { render, dispose };
};

import { EventEmitter } from 'node:events';

import { createRuntimeLink, type LinkStream } from './runtimeLink';

class FakeSocket extends EventEmitter implements LinkStream {
    readonly written: Record<string, unknown>[] = [];
    destroyed = false;
    write(chunk: string): boolean {
        if (this.destroyed) return false;
        chunk
            .split('\n')
            .filter(Boolean)
            .forEach(line => this.written.push(JSON.parse(line) as Record<string, unknown>));
        return true;
    }
    destroy(): void {
        this.destroyed = true;
        this.emit('close');
    }
    answer(line: unknown): void {
        this.emit('data', Buffer.from(`${JSON.stringify(line)}\n`));
    }
}

const linked = (timeoutMs?: number) => {
    const socket = new FakeSocket();
    const pushes: [string, unknown][] = [];
    let closed = 0;
    const link = createRuntimeLink(socket, {
        onPush: (type, data) => pushes.push([type, data]),
        onClose: () => {
            closed += 1;
        },
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    return { socket, link, pushes, closed: () => closed };
};

describe('createRuntimeLink', () => {
    it('watches the hold first, then forwards a page request as its type and data', async () => {
        const { socket, link } = linked();
        expect(socket.written[0]).toEqual({ jsonrpc: '2.0', id: 0, method: 'dou/runtime', params: { watch: true } });
        const reply = link.forward('RuntimeHello', { contracts: [1] });
        expect(socket.written[1]).toEqual({
            jsonrpc: '2.0',
            id: 1,
            method: 'dou/runtime',
            params: { type: 'RuntimeHello', data: { contracts: [1] } },
        });
        socket.answer({ jsonrpc: '2.0', id: 1, result: { type: 'OnRuntimeHello', success: true, data: { seq: 1 } } });
        await expect(reply).resolves.toEqual({
            ok: true,
            reply: { type: 'OnRuntimeHello', success: true, data: { seq: 1 } },
        });
    });

    it('reads replies split across chunks and several in one chunk', async () => {
        const { socket, link } = linked();
        const first = link.forward('RuntimeCall', {});
        const second = link.forward('RuntimeCall', {});
        const text = `${JSON.stringify({ id: 1, result: 'a' })}\n${JSON.stringify({ id: 2, result: 'b' })}\n`;
        socket.emit('data', text.slice(0, 7));
        socket.emit('data', text.slice(7));
        await expect(first).resolves.toEqual({ ok: true, reply: 'a' });
        await expect(second).resolves.toEqual({ ok: true, reply: 'b' });
    });

    it('passes only runtime events and session changes on to the page', () => {
        const { socket, pushes } = linked();
        socket.answer({ method: 'dou/runtime/push', params: { type: 'OnRuntimeEvent', data: { seq: 2 } } });
        socket.answer({ method: 'dou/runtime/push', params: { type: 'OnSomethingElse', data: {} } });
        socket.answer({ method: 'dou/runtime/push', params: { type: 'OnRuntimeSessionChanged', data: { seq: 3 } } });
        expect(pushes).toEqual([
            ['OnRuntimeEvent', { seq: 2 }],
            ['OnRuntimeSessionChanged', { seq: 3 }],
        ]);
    });

    it('reads a character whose bytes arrive in two chunks', async () => {
        const { socket, link } = linked();
        const reply = link.forward('RuntimeCall', {});
        const bytes = Buffer.from(`${JSON.stringify({ id: 1, result: '한글 메시지' })}\n`, 'utf8');
        const split = bytes.indexOf(Buffer.from('글', 'utf8')) + 1;
        socket.emit('data', bytes.subarray(0, split));
        socket.emit('data', bytes.subarray(split));
        await expect(reply).resolves.toEqual({ ok: true, reply: '한글 메시지' });
    });

    it('keeps waiting for the reply when a write is only queued', async () => {
        const { socket, link } = linked();
        socket.write = (chunk: string) => {
            FakeSocket.prototype.write.call(socket, chunk);
            return false;
        };
        const reply = link.forward('RuntimeCall', { big: true });
        socket.answer({ id: 1, result: 'done' });
        await expect(reply).resolves.toEqual({ ok: true, reply: 'done' });
    });

    it('maps an unknown method to NOT_FOUND and any other error to RUNTIME_FAILED', async () => {
        const { socket, link } = linked();
        const unknown = link.forward('RuntimeCall', {});
        const failed = link.forward('RuntimeCall', {});
        socket.answer({ id: 1, error: { code: -32601, message: 'unknown' } });
        socket.answer({ id: 2, error: { code: -32000, message: 'boom' } });
        await expect(unknown).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        await expect(failed).resolves.toEqual({ ok: false, code: 'RUNTIME_FAILED', message: 'boom' });
    });

    it('answers what is waiting with RUNTIME_STARTING when the engine goes away, and refuses new requests', async () => {
        const { socket, link, closed } = linked();
        const waiting = link.forward('RuntimeCall', {});
        socket.emit('close');
        await expect(waiting).resolves.toMatchObject({ ok: false, code: 'RUNTIME_STARTING' });
        await expect(link.forward('RuntimeCall', {})).resolves.toMatchObject({ ok: false, code: 'RUNTIME_STARTING' });
        expect(closed()).toBe(1);
    });

    it('times a request out', async () => {
        jest.useFakeTimers();
        try {
            const { link } = linked(1_000);
            const waiting = link.forward('RuntimeCall', {});
            jest.advanceTimersByTime(1_000);
            await expect(waiting).resolves.toMatchObject({ ok: false, code: 'TIMEOUT' });
        } finally {
            jest.useRealTimers();
        }
    });

    it('refuses a request too large for the engine socket instead of sending it', async () => {
        const { socket, link } = linked();
        const reply = link.forward('RuntimeCall', { blob: 'x'.repeat(1024 * 1024) });
        await expect(reply).resolves.toMatchObject({ ok: false, code: 'RUNTIME_FAILED' });
        expect(socket.written).toHaveLength(1);
    });
});

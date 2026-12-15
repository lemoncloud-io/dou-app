const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
if (!invoke) return;
const MESSAGE_MAX = 2000;
const RESULT_MAX = 64 * 1024;
const wellFormed = text => (typeof text.toWellFormed === 'function' ? text.toWellFormed() : text);
const answer = reply =>
    invoke('page_reply', { id: ID, reply }).catch(() =>
        invoke('page_reply', {
            id: ID,
            reply: { ok: false, code: 'page_failed', message: 'the answer could not be delivered' },
        }).catch(() => undefined)
    );
const failure = (code, message) => Object.assign(new Error(message), { code });
const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
const shown = value => {
    try {
        return JSON.stringify(value) ?? String(value);
    } catch {
        try {
            return String(value);
        } catch {
            return '[unprintable value]';
        }
    }
};
const thrown = error => {
    if (!(error instanceof Error)) return failure('script_failed', `the script threw ${shown(error)}`);
    const head = `${error.name}: ${error.message}`;
    const stack = typeof error.stack === 'string' ? error.stack : '';
    if (stack.startsWith(head)) return failure('script_failed', stack);
    return failure('script_failed', stack ? `${head}\n${stack}` : head);
};
const compile = source => {
    let expression = source.trimEnd();
    while (expression.endsWith(';')) expression = expression.slice(0, -1).trimEnd();
    try {
        return new AsyncFunction(`return (\n${expression}\n);`);
    } catch {
        try {
            return new AsyncFunction(source);
        } catch (error) {
            throw thrown(error);
        }
    }
};
const serialise = value => {
    let text;
    try {
        text = JSON.stringify(value, (key, item) => {
            if (typeof item === 'bigint') return item.toString();
            if (typeof item === 'string') return wellFormed(item);
            return item;
        });
    } catch (error) {
        throw failure('not_serialisable', `the result is not JSON-serialisable: ${error.message}`);
    }
    if (text === undefined) return 'null';
    const size = new TextEncoder().encode(text).length;
    if (size > RESULT_MAX) {
        throw failure('too_large', `the result is ${size} bytes as JSON; return at most ${RESULT_MAX}`);
    }
    return text;
};
const run = async () => {
    if (Date.now() > DEADLINE) {
        throw failure('page_timeout', 'the call arrived after its deadline, so nothing was done');
    }
    const script = compile(PARAMS.script);
    let value;
    try {
        value = await script();
    } catch (error) {
        throw thrown(error);
    }
    return JSON.parse(serialise(value));
};
run().then(
    result => answer({ ok: true, result }),
    error =>
        answer({
            ok: false,
            code: error.code || 'page_failed',
            message: wellFormed(
                (typeof error.message === 'string' ? error.message : shown(error)).slice(0, MESSAGE_MAX)
            ),
        })
);

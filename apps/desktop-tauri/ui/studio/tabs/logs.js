import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '로그',
        lead: '셸, 웹뷰, dou 엔진 로그와 Studio 이벤트를 실시간으로 봐요. 이 탭이 보일 때만 새로 읽어요.',
        source: '로그',
        sources: { webview: 'webview', shell: 'shell', node: 'node', events: '이벤트' },
        filter: '거르기',
        empty: '아직 줄이 없어요',
        nothing: '거른 결과가 없어요',
        lines: n => `${n}줄`,
        pause: '멈추기',
        resume: '이어 보기',
        who: { person: '사람', agent: '에이전트' },
    },
    en: {
        title: 'Logs',
        lead: 'Follow the shell, webview and dou engine logs and the Studio events live. It reads only while this tab is showing.',
        source: 'Log',
        sources: { webview: 'webview', shell: 'shell', node: 'node', events: 'events' },
        filter: 'Filter',
        empty: 'No lines yet',
        nothing: 'Nothing matches the filter',
        lines: n => `${n} lines`,
        pause: 'Pause',
        resume: 'Resume',
        who: { person: 'person', agent: 'agent' },
    },
};

const SOURCE_KEY = 'dou-studio-log';
const state = { source: 'webview', filter: '', paused: false, cursor: 0, events: [] };
try {
    const saved = localStorage.getItem(SOURCE_KEY);
    if (saved) state.source = saved;
} catch {
    state.source = 'webview';
}

const levelOf = text => {
    const lower = text.toLowerCase();
    if (/\berror\b|\bfailed\b|\bpanic/.test(lower)) return 'error';
    if (/\bwarn/.test(lower)) return 'warn';
    if (/\bdebug\b/.test(lower)) return 'debug';
    return 'info';
};

const time = (at, lang) =>
    new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

const ROW_MAX = 500;

export const tailOverlap = (old, next) => {
    if (old.length === 0) return next.length === 0 ? 0 : null;
    for (let n = Math.min(old.length, next.length); n > 0; n -= 1) {
        const from = old.length - n;
        let same = true;
        for (let i = 0; i < n && same; i += 1) same = old[from + i] === next[i];
        if (same) return n;
    }
    return null;
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    if (!T.sources[state.source]) state.source = 'webview';
    state.cursor = 0;
    state.events = [];
    let primed = false;

    const list = el('ol', { class: 'log-lines', 'aria-live': 'off' });
    const count = el('span', { class: 'muted' });
    const filter = el('input', {
        type: 'search',
        class: 'filter-input',
        placeholder: T.filter,
        value: state.filter,
        oninput: () => {
            state.filter = filter.value;
            paint();
        },
    });
    let rows = [];

    const eventText = entry => {
        const data = entry.data || {};
        const who = data.origin ? `[${T.who[data.origin] || data.origin}] ` : '';
        const rest = { ...data };
        delete rest.origin;
        return `${who}${entry.kind} ${JSON.stringify(rest)}`;
    };

    const needle = () => state.filter.trim().toLowerCase();
    const visible = list => {
        const text = needle();
        return text ? list.filter(row => row.text.toLowerCase().includes(text)) : list;
    };
    const rowNode = row =>
        el(
            'li',
            { 'data-level': row.level },
            row.at ? el('span', { class: 'at' }, row.at) : null,
            el('span', { class: 'text' }, row.text)
        );
    let shownCount = 0;
    const nearBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < 24;

    function paint() {
        const shown = visible(rows);
        const atBottom = nearBottom();
        shownCount = shown.length;
        list.replaceChildren(
            ...(shown.length === 0
                ? [el('li', { class: 'muted' }, rows.length === 0 ? T.empty : T.nothing)]
                : shown.map(rowNode))
        );
        count.textContent = T.lines(shown.length);
        if (atBottom) list.scrollTop = list.scrollHeight;
    }

    const append = added => {
        if (added.length === 0) return;
        rows = [...rows, ...added].slice(-ROW_MAX);
        const shown = visible(added);
        if (shown.length === 0) return;
        if (shownCount === 0) {
            paint();
            return;
        }
        const atBottom = nearBottom();
        list.append(...shown.map(rowNode));
        shownCount += shown.length;
        while (shownCount > ROW_MAX && list.firstChild) {
            list.firstChild.remove();
            shownCount -= 1;
        }
        count.textContent = T.lines(shownCount);
        if (atBottom) list.scrollTop = list.scrollHeight;
    };

    const replace = next => {
        rows = next;
        paint();
    };

    const read = async () => {
        if (state.paused) return;
        if (state.source === 'events') {
            const page = await k.invoke('studio_events', { cursor: state.cursor });
            const toRow = entry => ({
                at: time(entry.at, k.lang),
                level: entry.kind === 'error' ? 'error' : entry.data?.origin === 'agent' ? 'agent' : 'info',
                text: eventText(entry),
            });
            const fresh = !primed || page.reset;
            primed = true;
            state.events = (fresh ? page.events : [...state.events, ...page.events]).slice(-ROW_MAX);
            state.cursor = page.cursor;
            if (fresh) replace(state.events.map(toRow));
            else append(page.events.map(toRow));
        } else {
            const lines = await k.invoke('studio_logs', { file: state.source, lines: 300 });
            const old = rows.map(row => row.text);
            const overlap = tailOverlap(old, lines);
            const toRow = text => ({ at: null, level: levelOf(text), text });
            if (overlap === null) replace(lines.map(toRow));
            else append(lines.slice(overlap).map(toRow));
        }
    };

    const pause = el(
        'button',
        {
            type: 'button',
            class: 'action',
            onclick: () => {
                state.paused = !state.paused;
                pause.textContent = state.paused ? T.resume : T.pause;
            },
        },
        state.paused ? T.resume : T.pause
    );

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        k.seg(T.source, Object.entries(T.sources), state.source, value => {
            state.source = value;
            try {
                localStorage.setItem(SOURCE_KEY, value);
            } catch {
                state.source = value;
            }
            render(container, context);
        }),
        el('div', { class: 'row inline log-tools' }, filter, count, el('span', { class: 'panel-grow' }), pause),
        list
    );
    paint();
    k.poll(list, 2000, read);
};

import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '네트워크',
        lead: '웹뷰의 요청에 느린 망과 끊김을 재현한다.',
        preset: '속도',
        presets: { none: '제한 없음', fast: 'Fast 3G', slow: 'Slow 3G', off: '오프라인' },
        details: {
            none: '지연 없음',
            fast: '요청마다 150 ms 지연',
            slow: '요청마다 400 ms 지연',
            off: '모든 요청 실패 · 소켓 끊김',
        },
        latency: '응답 지연 (ms)',
        apply: '적용',
        webview: '웹뷰',
        webviewNote: 'fetch, XHR, WebSocket을 감싼다. 이미지와 미디어는 막지 않는다. 앱을 다시 켜면 풀린다.',
        on: '켬',
        off: '끔',
        offline: '오프라인',
    },
    en: {
        title: 'Network',
        lead: "Reproduce slow networks and drops on the webview's requests.",
        preset: 'Speed',
        presets: { none: 'No limit', fast: 'Fast 3G', slow: 'Slow 3G', off: 'Offline' },
        details: {
            none: 'No delay',
            fast: '150 ms on each request',
            slow: '400 ms on each request',
            off: 'Every request fails · sockets close',
        },
        latency: 'Response delay (ms)',
        apply: 'Apply',
        webview: 'Webview',
        webviewNote: 'Wraps fetch, XHR and WebSocket. Images and media are not covered. A restart clears it.',
        on: 'on',
        off: 'off',
        offline: 'Offline',
    },
};

const LATENCY = { none: 0, fast: 150, slow: 400 };

const presetOf = net => {
    if (net.offline) return 'off';
    return Object.keys(LATENCY).find(id => LATENCY[id] === net.latencyMs) ?? null;
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const net = view.state.net;

    const choose = async id => {
        const offline = id === 'off';
        const latencyMs = offline ? net.latencyMs : LATENCY[id];
        if (net.offline !== offline) await k.quietSet('net.offline', offline);
        if (!offline && net.latencyMs !== latencyMs) await k.quietSet('net.latencyMs', latencyMs);
    };

    const latency = el('input', {
        type: 'number',
        min: 0,
        max: 30000,
        step: 50,
        value: net.latencyMs,
        'aria-label': T.latency,
    });
    const chosen = presetOf(net);

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.preset),
        k.seg(T.preset, Object.entries(T.presets), chosen, choose),
        el('p', { class: 'note muted' }, chosen ? T.details[chosen] : `${net.latencyMs} ms`),
        el('h2', {}, T.latency),
        el(
            'div',
            { class: 'row inline' },
            latency,
            el(
                'button',
                {
                    type: 'button',
                    class: 'action',
                    onclick: async () => {
                        const ms = Math.max(0, Math.min(30000, Math.round(Number(latency.value) || 0)));
                        await k.quietSet('net.latencyMs', ms);
                    },
                },
                T.apply
            )
        ),
        el('h2', {}, T.webview),
        el(
            'div',
            { class: 'card' },
            k.line(
                T.offline,
                T.webviewNote,
                k.sw(T.offline, net.offline, on => k.quietSet('net.offline', on))
            )
        )
    );
};

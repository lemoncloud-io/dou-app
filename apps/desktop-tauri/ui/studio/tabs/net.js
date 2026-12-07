import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '네트워크',
        lead: '느린 망과 끊김을 재현해요. 웹뷰의 요청과 dou 엔진의 연결에 같이 걸 수 있어요.',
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
        webviewNote: 'fetch, XHR, WebSocket을 감싸요. 이미지와 미디어는 막지 못해요. 앱을 다시 켜면 풀려요.',
        engine: 'dou 엔진',
        engineNote: '로그인과 채팅 소켓은 엔진이 쥐고 있어요. 엔진 스위치는 dev 빌드나 DOU_NET_FAULTS=1에서만 켜져요.',
        follow: '엔진에도 같이 걸기',
        engineState: s =>
            ({
                ok: '엔진: 쓸 수 있음',
                not_allowed: '엔진: 허락되지 않음',
                unsupported: '엔진: 허락되지 않음 (이 엔진은 네트워크 스위치를 몰라요)',
                unavailable: '엔진: 연결 안 됨',
                failed: '엔진: 응답 오류',
                checking: '엔진: 확인 중…',
            })[s] || s,
        engineNow: s => `오프라인 ${s.offline ? '켬' : '끔'} · 지연 ${s.latencyMs} ms`,
        drop: '소켓 끊기',
        dropped: n => `엔진 소켓 ${n ?? 0}개를 끊었어요`,
        on: '켬',
        off: '끔',
        offline: '오프라인',
    },
    en: {
        title: 'Network',
        lead: "Reproduce slow networks and drops, for the webview's requests and the dou engine's connection together.",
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
        engine: 'dou engine',
        engineNote:
            'The engine holds the sign-in and the chat socket. Its switch works only in a dev build or with DOU_NET_FAULTS=1.',
        follow: 'Apply to the engine too',
        engineState: s =>
            ({
                ok: 'engine: available',
                not_allowed: 'engine: not allowed',
                unsupported: 'engine: not allowed (this engine has no network switch)',
                unavailable: 'engine: not connected',
                failed: 'engine: error',
                checking: 'engine: checking…',
            })[s] || s,
        engineNow: s => `offline ${s.offline ? 'on' : 'off'} · delay ${s.latencyMs} ms`,
        drop: 'Drop sockets',
        dropped: n => `Dropped ${n ?? 0} engine socket(s)`,
        on: 'on',
        off: 'off',
        offline: 'Offline',
    },
};

const LATENCY = { none: 0, fast: 150, slow: 400 };
const FOLLOW_KEY = 'dou-studio-net-engine';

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
    let engine = { status: 'checking' };
    let follow = false;
    try {
        follow = localStorage.getItem(FOLLOW_KEY) === '1';
    } catch {
        follow = false;
    }
    const ready = () => engine.status === 'ok';

    const toEngine = patch =>
        follow && ready()
            ? k
                  .invoke('studio_engine_net', { patch })
                  .then(result => {
                      if (result.status !== 'ok') context.notice(T.engineState(result.status), true);
                      return result;
                  })
                  .catch(k.fail)
            : Promise.resolve(null);

    const choose = async id => {
        const offline = id === 'off';
        const latencyMs = offline ? net.latencyMs : LATENCY[id];
        if (net.offline !== offline) await k.quietSet('net.offline', offline);
        if (!offline && net.latencyMs !== latencyMs) await k.quietSet('net.latencyMs', latencyMs);
        await toEngine(offline ? { offline: true } : { offline: false, latencyMs });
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

    const engineCard = () => {
        const engineReady = ready();
        return el(
            'div',
            { class: 'card' },
            k.line(
                T.engineState(engine.status),
                engineReady ? T.engineNow(engine) : engine.message || T.engineNote,
                el(
                    'span',
                    {
                        class: 'tag' + (engineReady ? ' on' : engine.status === 'checking' ? '' : ' bad'),
                        id: 'engine-status',
                    },
                    engineReady ? 'ok' : engine.status
                )
            ),
            k.line(
                T.follow,
                T.engineNote,
                k.sw(
                    T.follow,
                    follow && engineReady,
                    on => {
                        try {
                            localStorage.setItem(FOLLOW_KEY, on ? '1' : '0');
                        } catch {
                            follow = on;
                        }
                        render(container, context);
                    },
                    !engineReady
                )
            ),
            engineReady
                ? el(
                      'div',
                      { class: 'item' },
                      el(
                          'button',
                          {
                              type: 'button',
                              class: 'action',
                              onclick: () =>
                                  k
                                      .invoke('studio_engine_net', { patch: { dropSocket: true } })
                                      .then(result => {
                                          context.notice(
                                              result.status === 'ok'
                                                  ? T.dropped(result.dropped)
                                                  : T.engineState(result.status)
                                          );
                                          render(container, context);
                                      })
                                      .catch(k.fail),
                          },
                          T.drop
                      )
                  )
                : null
        );
    };
    let engineSlot = engineCard();
    const fillEngine = async () => {
        engine = await k
            .invoke('studio_engine_net')
            .catch(error => ({ status: 'unavailable', message: String(error) }));
        if (!engineSlot.isConnected) return;
        const next = engineCard();
        engineSlot.replaceWith(next);
        engineSlot = next;
    };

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
                        await toEngine({ latencyMs: ms });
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
                k.sw(T.offline, net.offline, async on => {
                    await k.quietSet('net.offline', on);
                    await toEngine({ offline: on });
                })
            )
        ),
        el('h2', {}, T.engine),
        engineSlot
    );
    fillEngine();
};

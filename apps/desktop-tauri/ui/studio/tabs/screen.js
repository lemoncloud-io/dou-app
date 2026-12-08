import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '화면',
        lead: '앱이 보이는 크기와 모양을 바꾼다. 바꾸면 가운데 화면에 바로 반영된다.',
        view: '표시 방식',
        views: { device: '기기', web: '웹 레이아웃' },
        device: '기기',
        custom: '직접 입력',
        width: '너비',
        height: '높이',
        apply: '적용',
        browser: '브라우저 크기',
        webNote: '기기 틀 없이 브라우저 크기로 띄운다. 앱은 --app-width(600px) 안에서 그려진다.',
        zoom: '확대',
        zoomOther: '직접 (50–200%)',
        fitted: scale => `창에 다 들어오도록 ${scale}%로 표시한다.`,
        safe: '안전 영역',
        safeDesc: '노치와 홈 인디케이터 여백을 앱에 알린다 (--safe-top, --safe-bottom).',
        safeOff: '웹 레이아웃에서는 쓰지 않는다.',
        compact: '접힌 창에서는 창 전체에 100%로 표시한다.',
    },
    en: {
        title: 'Screen',
        lead: 'Change the size and shape the app is shown in. The stage follows at once.',
        view: 'Layout',
        views: { device: 'Device', web: 'Web layout' },
        device: 'Device',
        custom: 'Custom',
        width: 'Width',
        height: 'Height',
        apply: 'Apply',
        browser: 'Browser size',
        webNote: 'No device frame, a browser-sized view. The app draws inside --app-width (600px).',
        zoom: 'Zoom',
        zoomOther: 'Other (50–200%)',
        fitted: scale => `Shown at ${scale}% so it fits the window.`,
        safe: 'Safe area',
        safeDesc: 'Tells the app about the notch and home indicator (--safe-top, --safe-bottom).',
        safeOff: 'Not used in the web layout.',
        compact: 'The compact window shows the app at 100% across the whole window.',
    },
};

const BROWSERS = [
    [1280, 800],
    [1024, 768],
    [768, 1024],
];
const ZOOMS = [75, 90, 100, 110];
const ZOOM_RANGE = [50, 200];

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const screen = view.state.screen;
    const layout = await k.invoke('studio_layout').catch(() => null);
    const nodes = [...k.head(T.title, T.lead)];

    nodes.push(
        el('h2', {}, T.view),
        k.seg(
            T.view,
            [
                ['device', T.views.device],
                ['web', T.views.web],
            ],
            screen.view,
            value => k.quietSet('screen.view', value)
        )
    );

    if (screen.view === 'device') {
        const devices = view.devices.map(d => [d.id, `${d.label} ${d.width}×${d.height}`]);
        const width = el('input', { type: 'number', min: 240, max: 3840, value: screen.width, 'aria-label': T.width });
        const height = el('input', {
            type: 'number',
            min: 240,
            max: 3840,
            value: screen.height,
            'aria-label': T.height,
        });
        nodes.push(
            el('h2', {}, T.device),
            el(
                'div',
                { class: 'choices', role: 'radiogroup', 'aria-label': T.device },
                devices.map(([id, name]) =>
                    el(
                        'button',
                        {
                            type: 'button',
                            role: 'radio',
                            'aria-checked': String(id === screen.device),
                            onclick: () => id !== screen.device && k.quietSet('screen.device', id),
                        },
                        name
                    )
                )
            ),
            el(
                'div',
                { class: 'row inline' },
                el('span', { class: 'muted' }, T.custom),
                width,
                el('span', { class: 'muted' }, '×'),
                height,
                el(
                    'button',
                    {
                        type: 'button',
                        class: 'action',
                        onclick: () =>
                            k.quietSet('screen.device', { width: Number(width.value), height: Number(height.value) }),
                    },
                    T.apply
                )
            ),
            el(
                'div',
                { class: 'card' },
                k.line(
                    T.safe,
                    T.safeDesc,
                    k.sw(T.safe, screen.safeArea, on => k.quietSet('screen.safeArea', on))
                )
            )
        );
    } else {
        const chosen = `${screen.webWidth}×${screen.webHeight}`;
        nodes.push(
            el('h2', {}, T.browser),
            k.seg(
                T.browser,
                BROWSERS.map(([w, h]) => [`${w}×${h}`, `${w}×${h}`]),
                chosen,
                value => {
                    const [width, height] = value.split('×').map(Number);
                    k.quietSet('screen.webSize', { width, height });
                }
            ),
            el('p', { class: 'note muted' }, T.webNote),
            el(
                'div',
                { class: 'card' },
                k.line(
                    T.safe,
                    T.safeOff,
                    k.sw(T.safe, false, () => undefined, true)
                )
            )
        );
    }

    const zooms = ZOOMS.includes(screen.zoom) ? ZOOMS : [...ZOOMS, screen.zoom].sort((a, b) => a - b);
    const zoomInput = el('input', {
        type: 'number',
        min: ZOOM_RANGE[0],
        max: ZOOM_RANGE[1],
        step: 5,
        value: screen.zoom,
        'aria-label': T.zoomOther,
    });
    const applyZoom = () => {
        const zoom = Math.round(Number(zoomInput.value));
        if (!Number.isFinite(zoom)) return;
        const clamped = Math.max(ZOOM_RANGE[0], Math.min(ZOOM_RANGE[1], zoom));
        if (clamped !== screen.zoom) k.quietSet('screen.zoom', clamped);
        else zoomInput.value = clamped;
    };
    zoomInput.addEventListener('keydown', event => event.key === 'Enter' && applyZoom());
    nodes.push(
        el('h2', {}, T.zoom),
        k.seg(
            T.zoom,
            zooms.map(z => [z, z + '%']),
            screen.zoom,
            value => k.quietSet('screen.zoom', value)
        ),
        el(
            'div',
            { class: 'row inline' },
            el('span', { class: 'muted' }, T.zoomOther),
            zoomInput,
            el('button', { type: 'button', class: 'action', onclick: applyZoom }, T.apply)
        )
    );
    const scale = layout && typeof layout.scale === 'number' ? Math.round(layout.scale * 100) : null;
    if (scale !== null && scale !== screen.zoom) nodes.push(el('p', { class: 'note muted' }, T.fitted(scale)));
    nodes.push(el('p', { class: 'note muted' }, T.compact));
    container.replaceChildren(...nodes);
};

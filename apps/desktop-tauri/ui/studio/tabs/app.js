import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '앱 설정',
        lead: 'DoU 앱의 설정 값과 디버그 토글이에요. 웹 디버그 오버레이의 Config 화면과 같은 키를 써요. 바꾸면 앱을 다시 불러와요.',
        theme: '앱 테마',
        themes: { system: '시스템', light: '라이트', dark: '다크' },
        language: '앱 언어',
        languages: { system: '시스템', ko: '한국어', en: 'English' },
        groups: [
            [
                '디버그',
                [
                    ['debug.overlayEnabled', '디버그 오버레이'],
                    ['log.keepDebug', '디버그 로그 남기기'],
                    ['log.console.mirror', '콘솔 로그 미러'],
                    ['log.upload.hold', '로그 업로드 보류'],
                    ['log.upload.enabled', '로그 업로드'],
                ],
            ],
            [
                'UI',
                [
                    ['ui.blurLastMessage', '마지막 메시지 흐리게'],
                    ['ui.onboardingCompleted', '온보딩 끝냄'],
                ],
            ],
        ],
        unset: '기본값',
        set: '바꿈',
        clear: '기본값으로',
        reset: '모두 기본값으로',
        checkout: '결제 방식',
        checkouts: { none: '없음 (지금)', web: '웹 결제' },
        checkoutNone: '구독 화면이 열리지 않아요. 웹 결제를 고르면 앱 안 /subscription/checkout 이 열려요.',
        checkoutWeb: '구글로 로그인한 계정이어야 해요. 다음 로드부터 적용돼요.',
        sandbox: '샌드박스',
        sandboxOn: '결제 호출에 ?sandbox=1이 붙고 카드 창이 mock이 돼요. 청구되지 않아요.',
        sandboxBlocked: '운영 빌드에서는 켤 수 없어요 (dev 빌드 전용).',
        flags: '기능 플래그(feature.*)는 웹이 로컬에서만 읽어서 아직 셸이 바꿀 수 없어요.',
    },
    en: {
        title: 'App settings',
        lead: "The DoU app's settings and debug toggles, the same keys as the web debug overlay's Config screen. A change reloads the app.",
        theme: 'App theme',
        themes: { system: 'System', light: 'Light', dark: 'Dark' },
        language: 'App language',
        languages: { system: 'System', ko: '한국어', en: 'English' },
        groups: [
            [
                'Debug',
                [
                    ['debug.overlayEnabled', 'Debug overlay'],
                    ['log.keepDebug', 'Keep debug logs'],
                    ['log.console.mirror', 'Mirror console logs'],
                    ['log.upload.hold', 'Hold log upload'],
                    ['log.upload.enabled', 'Log upload'],
                ],
            ],
            [
                'UI',
                [
                    ['ui.blurLastMessage', 'Blur the last message'],
                    ['ui.onboardingCompleted', 'Onboarding done'],
                ],
            ],
        ],
        unset: 'default',
        set: 'changed',
        clear: 'Use the default',
        reset: 'All to defaults',
        checkout: 'Checkout',
        checkouts: { none: 'None (today)', web: 'Web checkout' },
        checkoutNone: 'The subscription screen stays closed. Web checkout opens /subscription/checkout in the app.',
        checkoutWeb: 'Needs an account signed in with Google. Applies from the next load.',
        sandbox: 'Sandbox',
        sandboxOn: 'Checkout calls get ?sandbox=1 and the card page is a mock. Nothing is charged.',
        sandboxBlocked: 'Not available in a release build (dev builds only).',
        flags: 'Feature flags (feature.*) are read by the web locally, so the shell cannot change them yet.',
    },
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const app = view.app || {};
    const checkout = view.state.checkout;

    const choice = (label, key, names) => {
        const current = app[key] ?? 'system';
        return [
            el('h2', {}, label),
            k.seg(label, Object.entries(names), current, value =>
                k.quietSet('app.' + key, value === 'system' ? null : value)
            ),
        ];
    };

    const toggle = ([key, label]) => {
        const value = app[key];
        const tag = el('span', { class: 'tag' + (value == null ? '' : ' on') }, value == null ? T.unset : T.set);
        const control = el(
            'div',
            { class: 'row inline tight' },
            value == null
                ? null
                : el(
                      'button',
                      {
                          type: 'button',
                          class: 'icon-button',
                          'aria-label': T.clear,
                          'data-tip': T.clear,
                          onclick: () => k.quietSet('app.' + key, null),
                      },
                      '↺'
                  ),
            k.sw(label, value === true, on => k.quietSet('app.' + key, on))
        );
        return k.line(label, key, control, tag);
    };

    const touched = T.groups.flatMap(([, items]) => items.map(([key]) => key)).filter(key => app[key] != null);

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        ...choice(T.theme, 'ui.theme', T.themes),
        ...choice(T.language, 'ui.language', T.languages),
        ...T.groups.flatMap(([title, items]) => [el('h2', {}, title), el('div', { class: 'card' }, items.map(toggle))]),
        el(
            'div',
            { class: 'row' },
            el(
                'button',
                {
                    type: 'button',
                    class: 'action',
                    disabled: touched.length === 0,
                    onclick: () =>
                        k.quietSet(
                            'batch',
                            touched.map(key => ({ key: 'app.' + key, value: null }))
                        ),
                },
                T.reset
            )
        ),
        el('p', { class: 'note muted' }, T.flags),
        el('h2', {}, T.checkout),
        k.seg(T.checkout, Object.entries(T.checkouts), checkout.mode, value => k.quietSet('checkout.mode', value)),
        el('p', { class: 'note muted' }, checkout.mode === 'web' ? T.checkoutWeb : T.checkoutNone),
        el(
            'div',
            { class: 'card' },
            k.line(
                T.sandbox,
                view.sandboxAllowed ? T.sandboxOn : T.sandboxBlocked,
                k.sw(T.sandbox, checkout.sandbox, on => k.quietSet('checkout.sandbox', on), !view.sandboxAllowed)
            )
        )
    );
};

import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '테마',
        lead: 'DoU 앱의 디자인 토큰을 덮어써서 색과 모양을 바로 바꿔 봐요. 앱 설정의 테마(라이트·다크)와는 따로예요.',
        presets: '프리셋',
        deployed: '배포 그대로',
        light: '라이트',
        dark: '다크',
        saved: '저장됨',
        groups: [
            ['색', ['--primary', '--primary-foreground', '--main-accent', '--background', '--well', '--card']],
            ['글자 · 테두리', ['--foreground', '--muted-foreground', '--border']],
            ['모양', ['--radius']],
        ],
        desc: {
            '--primary': '강조색 · 내 말풍선 · 보내기',
            '--primary-foreground': '강조색 위 글자',
            '--main-accent': '포커스 링 · 인증 강조',
            '--background': '기본 배경',
            '--well': '채팅 배경',
            '--card': '말풍선 · 헤더 · 입력창',
            '--foreground': '글자',
            '--muted-foreground': '보조 글자',
            '--border': '테두리',
            '--radius': '말풍선 모서리',
        },
        all: '모든 토큰',
        filter: '토큰 이름으로 찾기',
        changed: '바꿈',
        clear: '되돌리기',
        reset: '초기화',
        resetHelp: '프리셋과 바꾼 토큰을 모두 지우고 배포된 값으로 돌아가요.',
        copy: 'CSS 복사',
        copied: 'CSS를 복사했어요',
        saveAs: '내 테마로 저장',
        name: '이름 (a-z, 0-9, -)',
        save: '저장',
        remove: '지우기',
        removed: name => `‘${name}’를 지웠어요`,
        savedAs: name => `‘${name}’로 저장했어요`,
        both: '덮어쓴 값은 라이트와 다크에 똑같이 적용돼요.',
    },
    en: {
        title: 'Theme',
        lead: "Override the DoU app's design tokens to try colours and shapes live. Separate from the app's own light or dark theme.",
        presets: 'Presets',
        deployed: 'As deployed',
        light: 'Light',
        dark: 'Dark',
        saved: 'Saved',
        groups: [
            ['Colour', ['--primary', '--primary-foreground', '--main-accent', '--background', '--well', '--card']],
            ['Text and lines', ['--foreground', '--muted-foreground', '--border']],
            ['Shape', ['--radius']],
        ],
        desc: {
            '--primary': 'Accent · my bubbles · send',
            '--primary-foreground': 'Text on the accent',
            '--main-accent': 'Focus ring · verification accent',
            '--background': 'Base background',
            '--well': 'Chat background',
            '--card': 'Bubbles · headers · composer',
            '--foreground': 'Text',
            '--muted-foreground': 'Secondary text',
            '--border': 'Borders',
            '--radius': 'Bubble corners',
        },
        all: 'All tokens',
        filter: 'Find a token by name',
        changed: 'changed',
        clear: 'Revert',
        reset: 'Reset',
        resetHelp: 'Clears the preset and every changed token and goes back to the deployed values.',
        copy: 'Copy CSS',
        copied: 'Copied the CSS',
        saveAs: 'Save as my theme',
        name: 'Name (a-z, 0-9, -)',
        save: 'Save',
        remove: 'Remove',
        removed: name => `Removed ‘${name}’`,
        savedAs: name => `Saved as ‘${name}’`,
        both: 'An override applies to light and dark alike.',
    },
};

const tinted = (node, color) => {
    if (color) node.style.background = color;
    return node;
};

const paint = value => {
    const v = String(value || '').trim();
    if (/^\d+(\.\d+)?\s+\d+(\.\d+)?%\s+\d+(\.\d+)?%$/.test(v)) return `hsl(${v})`;
    if (/^(#|rgb|hsl|oklch|oklab)/i.test(v)) return v;
    return null;
};

let filterText = '';

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const theme = view.state.theme;
    const tokens = view.tokens || { light: {}, dark: {}, effective: {} };
    const base = theme.preset === 'dark' ? tokens.dark : tokens.light;
    const shown = name => tokens.effective[name] ?? base[name] ?? '';

    const swatchOf = set => {
        const a = paint(set['--primary']);
        const b = paint(set['--background'] ?? set['--card']);
        return el(
            'span',
            { class: 'swatch-pair', 'aria-hidden': 'true' },
            tinted(el('span'), b || 'var(--surface)'),
            tinted(el('span'), a || 'var(--accent)')
        );
    };
    const presetButton = (id, label, set, sub) =>
        el(
            'button',
            {
                type: 'button',
                role: 'radio',
                class: 'preset',
                'aria-checked': String(theme.preset === id),
                onclick: () => theme.preset !== id && k.quietSet('theme.preset', id || 'none'),
            },
            swatchOf(set),
            el('span', { class: 'name' }, label),
            sub ? el('span', { class: 'sub' }, sub) : null
        );
    const presets = el(
        'div',
        { class: 'presets', role: 'radiogroup', 'aria-label': T.presets },
        presetButton('', T.deployed, tokens.light),
        presetButton('light', T.light, tokens.light),
        presetButton('dark', T.dark, tokens.dark),
        ...Object.keys(theme.saved || {}).map(name => presetButton(name, name, theme.saved[name], T.saved))
    );

    const tokenRow = name => {
        const changed = Object.prototype.hasOwnProperty.call(theme.tokens, name);
        const value = shown(name);
        const input = el('input', {
            type: 'text',
            class: 'token-value',
            spellcheck: 'false',
            value,
            'aria-label': name,
            onchange: () => {
                const next = input.value.trim();
                if (next === value) return;
                k.quietSet('theme.token.' + name, next === '' ? null : next);
            },
            onkeydown: event => event.key === 'Enter' && input.blur(),
        });
        const color = paint(value);
        return el(
            'div',
            { class: 'token' + (changed ? ' changed' : '') },
            tinted(
                el('span', {
                    class: 'swatch',
                    'data-empty': String(!color),
                    'aria-hidden': 'true',
                }),
                color
            ),
            el(
                'span',
                { class: 'token-name' },
                el('code', {}, name),
                T.desc[name] ? el('span', { class: 'desc' }, T.desc[name]) : null
            ),
            input,
            changed
                ? el(
                      'button',
                      {
                          type: 'button',
                          class: 'icon-button',
                          'aria-label': T.clear + ' ' + name,
                          'data-tip': T.clear,
                          onclick: () => k.quietSet('theme.token.' + name, null),
                      },
                      '↺'
                  )
                : el('span', { class: 'token-gap' })
        );
    };

    const allNames = [
        ...new Set([...Object.keys(tokens.light), ...Object.keys(tokens.dark), ...Object.keys(theme.tokens)]),
    ]
        .filter(name => !name.startsWith('--app-'))
        .sort();
    const allList = el('div', { class: 'card tokens' });
    const fillAll = () =>
        allList.replaceChildren(...allNames.filter(name => name.includes(filterText.trim())).map(tokenRow));
    fillAll();
    const filter = el('input', {
        type: 'search',
        class: 'filter-input',
        placeholder: T.filter,
        value: filterText,
        oninput: () => {
            filterText = filter.value;
            fillAll();
        },
    });

    const nameInput = el('input', { type: 'text', class: 'filter-input', placeholder: T.name, spellcheck: 'false' });
    const css = () =>
        ':root {\n' +
        Object.entries(tokens.effective)
            .map(([name, value]) => `    ${name}: ${value};`)
            .join('\n') +
        '\n}\n';

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.presets),
        presets,
        ...T.groups.flatMap(([title, names]) => [
            el('h2', {}, title),
            el('div', { class: 'card tokens' }, names.map(tokenRow)),
        ]),
        el('p', { class: 'note muted' }, T.both),
        el(
            'details',
            { class: 'more', open: filterText !== '' },
            el('summary', {}, `${T.all} (${allNames.length})`),
            filter,
            allList
        ),
        el('h2', {}, T.saveAs),
        el(
            'div',
            { class: 'row inline' },
            nameInput,
            el(
                'button',
                {
                    type: 'button',
                    class: 'action',
                    onclick: () => {
                        const name = nameInput.value.trim();
                        k.set('theme.save', name)
                            .then(() => context.notice(T.savedAs(name)))
                            .catch(() => null);
                    },
                },
                T.save
            ),
            theme.saved && theme.saved[theme.preset]
                ? el(
                      'button',
                      {
                          type: 'button',
                          class: 'action',
                          onclick: () => {
                              const name = theme.preset;
                              k.set('theme.remove', name)
                                  .then(() => context.notice(T.removed(name)))
                                  .catch(() => null);
                          },
                      },
                      `${T.remove} ‘${theme.preset}’`
                  )
                : null
        ),
        el(
            'div',
            { class: 'row' },
            el(
                'button',
                {
                    type: 'button',
                    class: 'action',
                    onclick: () =>
                        navigator.clipboard
                            .writeText(css())
                            .then(() => context.notice(T.copied))
                            .catch(k.fail),
                },
                T.copy
            ),
            el(
                'button',
                {
                    type: 'button',
                    class: 'action',
                    'data-tip': T.resetHelp,
                    onclick: () => k.quietSet('theme.reset', true),
                },
                T.reset
            )
        )
    );
};

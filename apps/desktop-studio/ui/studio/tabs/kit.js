const ERRORS = {
    ko: {
        bad_value: '값이 올바르지 않다',
        unknown_key: '알 수 없는 항목이다',
        unavailable: '지금은 쓸 수 없다',
        not_allowed: '허용되지 않았다',
        failed: '실패했다',
    },
    en: {
        bad_value: 'That value does not fit',
        unknown_key: 'Unknown setting',
        unavailable: 'Not available right now',
        not_allowed: 'Not allowed',
        failed: 'Failed',
    },
};

export const kit = context => {
    const { el, invoke } = context;
    const lang = context.lang();
    const pick = text => text[lang] || text.en;

    const why = error => {
        if (error && typeof error === 'object' && error.code) {
            const head = pick(ERRORS)[error.code] || error.code;
            return error.message ? `${head}: ${error.message}` : head;
        }
        return String(error);
    };
    const fail = error => context.notice(why(error), true);

    const get = () => invoke('studio_get');
    const set = (key, value) =>
        invoke('studio_set', { key, value }).catch(error => {
            fail(error);
            throw error;
        });
    const quietSet = (key, value) => set(key, value).catch(() => null);

    const seg = (label, options, chosen, onPick, disabled = false) =>
        el(
            'div',
            { class: 'segmented', role: 'radiogroup', 'aria-label': label },
            options.map(([value, name]) =>
                el(
                    'button',
                    {
                        type: 'button',
                        role: 'radio',
                        'aria-checked': String(value === chosen),
                        disabled,
                        onclick: () => value !== chosen && onPick(value),
                    },
                    name
                )
            )
        );

    const sw = (label, on, onFlip, disabled = false) =>
        el('button', {
            type: 'button',
            role: 'switch',
            class: 'switch',
            'aria-label': label,
            'aria-checked': String(Boolean(on)),
            disabled,
            onclick: () => onFlip(!on),
        });

    const line = (title, desc, control, extra) =>
        el(
            'div',
            { class: 'item' },
            el(
                'div',
                { class: 'grow' },
                el('span', { class: 'name' }, title, extra || null),
                desc ? el('span', { class: 'desc' }, desc) : null
            ),
            control
        );

    const field = (label, props = {}) =>
        el(
            'label',
            { class: 'field' },
            el('span', {}, label),
            el('input', { type: 'text', spellcheck: 'false', ...props })
        );

    const head = (title, lead) => [el('h1', { class: 'page-title' }, title), el('p', { class: 'lead' }, lead)];

    const live = node => node.isConnected && document.documentElement.dataset.expanded === 'true';

    const poll = (node, every, work) => {
        let timer = null;
        let first = true;
        const tick = async () => {
            if (!live(node)) return;
            if (first || !document.hidden) await work().catch(() => null);
            first = false;
            if (live(node)) timer = setTimeout(tick, every);
        };
        tick();
        return () => clearTimeout(timer);
    };

    return { lang, pick, why, fail, get, set, quietSet, seg, sw, line, field, head, live, poll, el, invoke };
};

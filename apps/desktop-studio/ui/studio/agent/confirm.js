(() => {
    const A = window.douAgent;
    if (!A) return;
    const { el } = A;

    let dialog = null;
    let menu = null;

    const focusables = root => [...root.querySelectorAll('button:not(:disabled), [tabindex="0"]')];

    const ask = ({ title, body, confirm, cancel, danger = true }) =>
        new Promise(resolve => {
            if (dialog) dialog.finish(false);
            const box = el('div', {
                class: 'logout-dialog',
                role: 'alertdialog',
                'aria-modal': 'true',
                'aria-labelledby': 'confirm-title',
                'aria-describedby': body ? 'confirm-body' : null,
            });
            const layer = el('div', { class: 'logout-layer' }, box);
            const back = document.activeElement;
            const finish = answer => {
                if (!dialog) return;
                dialog = null;
                layer.remove();
                back?.focus?.();
                resolve(answer);
            };
            layer.addEventListener('click', event => {
                if (event.target === layer) finish(false);
            });
            const no = A.button(cancel, () => finish(false));
            const yes = A.button(confirm, () => finish(true), true);
            if (danger) yes.classList.add('danger');
            box.append(
                el('h2', { id: 'confirm-title' }, title),
                body ? el('p', { id: 'confirm-body', class: 'muted' }, body) : null,
                el('div', { class: 'row actions' }, no, yes)
            );
            dialog = { box, finish };
            document.body.append(layer);
            no.focus();
        });

    const closeMenu = (focusAnchor = false) => {
        if (!menu) return;
        const { node, anchor } = menu;
        menu = null;
        node.remove();
        anchor.setAttribute('aria-expanded', 'false');
        if (focusAnchor) anchor.focus();
    };

    const openMenu = (anchor, items) => {
        const again = menu?.anchor === anchor;
        closeMenu();
        if (again) return;
        const node = el('div', { class: 'more-menu', role: 'menu' });
        for (const item of items) {
            const row = el(
                'button',
                {
                    type: 'button',
                    role: 'menuitem',
                    class: 'more-item' + (item.danger ? ' danger-text' : ''),
                    onclick: () => {
                        closeMenu(true);
                        item.run();
                    },
                },
                item.label
            );
            if (item.tip) row.dataset.tip = item.tip;
            node.append(row);
        }
        document.body.append(node);
        const box = anchor.getBoundingClientRect();
        const width = Math.max(140, node.offsetWidth);
        node.style.left = Math.max(8, Math.min(box.right - width, innerWidth - width - 8)) + 'px';
        const below = box.bottom + 4 + node.offsetHeight <= innerHeight - 8;
        node.style.top = (below ? box.bottom + 4 : Math.max(8, box.top - 4 - node.offsetHeight)) + 'px';
        anchor.setAttribute('aria-expanded', 'true');
        menu = { node, anchor };
        focusables(node)[0]?.focus();
    };

    document.addEventListener(
        'mousedown',
        event => {
            if (menu && !menu.node.contains(event.target) && !menu.anchor.contains(event.target)) closeMenu();
        },
        true
    );
    addEventListener('resize', () => closeMenu());
    document.addEventListener(
        'scroll',
        event => {
            if (menu && !menu.node.contains(event.target)) closeMenu();
        },
        true
    );

    document.addEventListener(
        'keydown',
        event => {
            if (dialog) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    dialog.finish(false);
                } else if (event.key === 'Tab') {
                    const items = focusables(dialog.box);
                    const first = items[0];
                    const last = items[items.length - 1];
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault();
                        first.focus();
                    } else if (!dialog.box.contains(document.activeElement)) {
                        event.preventDefault();
                        first.focus();
                    }
                }
                return;
            }
            if (!menu) return;
            const items = focusables(menu.node);
            const now = items.indexOf(document.activeElement);
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeMenu(true);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                items[(now + step + items.length) % items.length]?.focus();
            } else if (event.key === 'Tab') {
                closeMenu();
            }
        },
        true
    );

    const moreButton = (label, items) => {
        const node = el(
            'button',
            {
                type: 'button',
                class: 'icon-button more-button',
                'aria-label': label,
                'aria-haspopup': 'menu',
                'aria-expanded': 'false',
                onclick: event => {
                    event.stopPropagation();
                    openMenu(node, typeof items === 'function' ? items() : items);
                },
            },
            el('span', { 'aria-hidden': 'true' }, '⋯')
        );
        node.dataset.tip = label;
        return node;
    };

    window.douConfirm = { ask, moreButton, closeMenu };
})();

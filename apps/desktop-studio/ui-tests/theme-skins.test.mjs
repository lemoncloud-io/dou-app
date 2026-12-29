import assert from 'node:assert/strict';
import { test } from 'node:test';

const { render } = await import('../ui/studio/tabs/theme.js');

const skin = {
    format: 'dou-skin',
    version: 1,
    name: 'blackbean',
    label: 'Black bean',
    dark: { background: '265 18% 9%' },
};

const el = (tag, props = {}, ...children) => ({
    tag,
    props: props || {},
    children: children.flat(Infinity),
    style: {},
    value: '',
    files: [],
    click: () => undefined,
    replaceChildren: () => undefined,
});
const textOf = node =>
    node == null || node === false ? '' : typeof node === 'string' ? node : (node.children || []).map(textOf).join('');
const all = (nodes, found = []) => {
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        found.push(node);
        all(node.children || [], found);
    }
    return found;
};

const mount = async (theme = {}, { answer = {}, confirm = true } = {}) => {
    const calls = [];
    const notices = [];
    const asked = [];
    let nodes = [];
    globalThis.window = { douConfirm: { ask: async options => (asked.push(options), confirm) } };
    const view = {
        state: { theme: { preset: '', tokens: {}, saved: {}, skin: '', skins: {}, ...theme } },
        tokens: { light: { '--brand': '217 63% 17%' }, dark: {}, effective: {} },
    };
    await render(
        { replaceChildren: (...children) => (nodes = children) },
        {
            el,
            lang: () => 'en',
            notice: (text, bad) => notices.push([text, Boolean(bad)]),
            invoke: async (name, args) => {
                if (name === 'studio_get') return view;
                calls.push([name, args]);
                return answer;
            },
        }
    );
    const settle = () => new Promise(resolve => setTimeout(resolve, 5));
    const button = text => all(nodes).find(node => node.tag === 'button' && textOf(node).includes(text));
    const choose = async (text, size = text.length) => {
        const input = all(nodes).find(node => node.props.type === 'file');
        input.files = [{ size, text: async () => text }];
        input.props.onchange();
        await settle();
    };
    return { calls, notices, asked, button, choose, settle, text: () => nodes.map(textOf).join(' ') };
};

test('importing a file hands its contents to the shell', async () => {
    const page = await mount();
    await page.choose(JSON.stringify(skin));
    assert.deepEqual(page.calls, [['studio_set', { key: 'theme.skin.import', value: skin }]]);
    assert.deepEqual(page.asked, []);
    assert.deepEqual(page.notices, [['Imported ‘Black bean’', false]]);
});

test('a file that is not JSON or is too big is refused before the shell sees it', async () => {
    const page = await mount();
    await page.choose('body {}');
    await page.choose('{}', 70_000);
    assert.deepEqual(page.calls, []);
    assert.ok(page.notices.length === 2 && page.notices.every(([, bad]) => bad));
});

test('a skin with a name already here asks first', async () => {
    const kept = await mount({ skins: { blackbean: skin } }, { confirm: false });
    await kept.choose(JSON.stringify(skin));
    assert.equal(kept.asked.length, 1);
    assert.deepEqual(kept.calls, []);
    const replaced = await mount({ skins: { blackbean: skin } });
    await replaced.choose(JSON.stringify(skin));
    assert.equal(replaced.calls.length, 1);
});

test('the chosen skin can be exported, removed and turned off', async () => {
    const page = await mount(
        { skin: 'blackbean', skins: { blackbean: skin } },
        { answer: { saved: true, file: 'blackbean.dou-skin.json' } }
    );
    page.button('Export').props.onclick();
    page.button('Remove').props.onclick();
    page.button('No skin').props.onclick();
    await page.settle();
    assert.deepEqual(page.calls, [
        ['studio_skin_export', { name: 'blackbean' }],
        ['studio_set', { key: 'theme.skin.remove', value: 'blackbean' }],
        ['studio_set', { key: 'theme.skin', value: 'none' }],
    ]);
    assert.ok(page.notices.some(([text]) => text === 'Saved as blackbean.dou-skin.json'));
});

test('a preset or an edited token over the skin is pointed out', async () => {
    const chosen = { skin: 'blackbean', skins: { blackbean: skin } };
    assert.ok(!(await mount(chosen)).text().includes('covers the skin'));
    assert.ok((await mount({ ...chosen, preset: 'light' })).text().includes('covers the skin'));
    assert.ok((await mount({ ...chosen, tokens: { '--primary': '0 0% 0%' } })).text().includes('covers the skin'));
    assert.equal((await mount()).button('Export'), undefined);
});

test('the token list says it holds the colours of the app, not of the skin', async () => {
    const chosen = { skin: 'blackbean', skins: { blackbean: skin } };
    assert.ok((await mount(chosen)).text().includes('without the skin'));
    assert.ok(!(await mount()).text().includes('without the skin'));
});

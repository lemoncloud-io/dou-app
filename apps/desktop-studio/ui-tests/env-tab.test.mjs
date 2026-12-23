import assert from 'node:assert/strict';
import { test } from 'node:test';

const { LOCAL_WEB, harnessCommands, matchOf, render, screenOf, serverRequest, setupOf, webFor } = await import(
    '../ui/studio/tabs/env.js'
);

const el = (tag, props = {}, ...children) => ({ tag, props: props || {}, children: children.flat(Infinity) });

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

const viewOf = ({
    selected = 'prod',
    screen = 'prod',
    url = 'https://dou.chatic.io',
    local = null,
    personFile = false,
}) => ({
    source: { kind: 'url', url, stage: 'prod', build: 'prod', folderAllowed: false },
    server: {
        selected,
        screen,
        mismatch: screen !== null && screen !== selected,
        align: screen !== null && screen !== selected ? selected : null,
        local,
    },
    envFile: {
        present: personFile || selected === 'local',
        origin: selected === 'local' ? 'local' : personFile ? 'file' : 'build',
    },
    engine: { status: 'running' },
});

const mount = async (view, answer = { engine: 'restarting' }) => {
    const calls = [];
    const notices = [];
    let nodes = [];
    const container = { replaceChildren: (...children) => (nodes = children) };
    const context = {
        el,
        lang: () => 'ko',
        notice: text => notices.push(text),
        invoke: async (name, args) => {
            calls.push([name, args]);
            return name === 'studio_get' ? view : answer;
        },
    };
    await render(container, context);
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const button = text => {
        const found = all(nodes).find(node => node.tag === 'button' && textOf(node).includes(text));
        assert.ok(
            found,
            `no button with ${text}: ${all(nodes)
                .filter(n => n.tag === 'button')
                .map(textOf)
                .join(' | ')}`
        );
        return found;
    };
    const click = async text => {
        button(text).props.onclick();
        await settle();
        await settle();
    };
    const sets = () => calls.filter(([name]) => name === 'studio_set').map(([, args]) => args);
    return { text: () => all(nodes).map(textOf).join('\n'), click, sets, notices, button };
};

test('picking a server sends the screen along with it', async () => {
    assert.equal(webFor('prod'), 'prod');
    assert.equal(webFor('local'), LOCAL_WEB);
    assert.equal(webFor('local', 'http://localhost:5003'), 'http://localhost:5003');
    assert.deepEqual(serverRequest('dev'), { value: 'dev' });
    assert.deepEqual(serverRequest('local'), { value: { server: 'local', web: LOCAL_WEB } });
    assert.deepEqual(serverRequest('local', { web: 'http://localhost:5003' }), {
        value: { server: 'local', web: 'http://localhost:5003' },
    });

    const tab = await mount(viewOf({}));
    await tab.click('로컬 서버');
    assert.deepEqual(tab.sets(), [{ key: 'env.server', value: { server: 'local', web: LOCAL_WEB } }]);
});

test('picking the local server moves to its own profile and says so', async () => {
    const tab = await mount(viewOf({}), { opening: true });
    await tab.click('로컬 서버');
    assert.deepEqual(tab.sets(), [{ key: 'env.server', value: { server: 'local', web: LOCAL_WEB } }]);
    assert.match(tab.notices.join('\n'), /로컬 서버 전용 프로필로 옮겨 가요/);

    const local = await mount(viewOf({ selected: 'local', screen: 'local', url: LOCAL_WEB, local: { status: 'on' } }), {
        switched: { switched: true },
    });
    assert.match(local.text(), /이 프로필은 로컬 서버 전용이에요/);
    await local.click('운영 서버');
    assert.deepEqual(local.sets(), [{ key: 'env.server', value: 'prod' }]);
    assert.match(local.notices.join('\n'), /운영 서버 프로필로 옮겼어요/);
});

test('changing only the screen shows the warning and the button that aligns it', async () => {
    const tab = await mount(viewOf({ selected: 'prod', screen: 'dev', url: 'https://dou-dev.chatic.io' }));
    assert.match(tab.text(), /화면은 개발 서버, 백그라운드는 운영 서버를 봐요/);
    await tab.click('화면도 운영 웹으로 맞추기');
    assert.deepEqual(tab.sets(), [{ key: 'env.source', value: 'prod' }]);

    const same = await mount(viewOf({}));
    assert.match(same.text(), /화면과 백그라운드가 같은 운영 서버를 봐요/);
    assert.ok(!same.text().includes('맞추기'));

    const screenOnly = await mount(viewOf({}));
    await screenOnly.click('개발 웹');
    assert.deepEqual(screenOnly.sets(), [{ key: 'env.source', value: 'dev' }]);
});

test('after a restart the default web against the local server offers the local web again', async () => {
    const tab = await mount(viewOf({ selected: 'local', screen: 'prod', local: { status: 'on', routes: 9 } }));
    assert.match(tab.text(), /화면은 운영 서버, 백그라운드는 로컬 서버를 봐요/);
    await tab.click('화면도 로컬 웹으로 맞추기');
    assert.deepEqual(tab.sets(), [{ key: 'env.source', value: LOCAL_WEB }]);
});

test('an off local server shows the steps and the commands to copy', async () => {
    const off = setupOf({ selected: 'local', local: { status: 'off' } });
    assert.deepEqual(
        off.steps.map(step => step.state),
        ['todo', 'now', 'todo']
    );
    assert.equal(off.on, false);
    assert.equal(setupOf({ selected: 'prod' }), null);
    assert.deepEqual(
        setupOf({ selected: 'local', local: { status: 'on', routes: 9 } }).steps.map(step => step.state),
        ['done', 'done', 'now']
    );

    const tab = await mount(viewOf({ selected: 'local', screen: 'local', url: LOCAL_WEB, local: { status: 'off' } }));
    const text = tab.text();
    assert.match(text, /로컬 서버 준비하기/);
    assert.match(text, /꺼져 있어요/);
    assert.match(text, /node bin\/harness\.ts up declarations\/declaration\.yml/);
    assert.ok(tab.button('명령 복사'));
    assert.ok(!/하네스|엔진/.test(text), 'the panel speaks without internal words');

    const on = await mount(
        viewOf({ selected: 'local', screen: 'local', url: LOCAL_WEB, local: { status: 'on', routes: 9 } })
    );
    assert.match(on.text(), /켜졌어요/);
    assert.ok(!on.text().includes('node bin/harness.ts'));
});

test('the screen and the match follow the same rules as the shell', () => {
    assert.equal(screenOf({ url: 'https://dou.chatic.io/' }), 'prod');
    assert.equal(screenOf({ url: 'https://dou-dev.chatic.io' }), 'dev');
    assert.equal(screenOf({ url: 'http://localhost:5023/' }), 'local');
    assert.equal(screenOf({ kind: 'folder' }), 'local');
    assert.equal(screenOf({ url: 'https://x.test' }), null);
    for (const engine of ['prod', 'dev', 'local']) {
        for (const screen of ['prod', 'dev', 'local']) {
            const match = matchOf({ selected: engine, screen, mismatch: engine !== screen });
            assert.equal(match.state, engine === screen ? 'same' : 'mismatch');
            assert.equal(match.align, engine === screen ? null : engine);
        }
    }
    assert.match(harnessCommands('<repos>'), /export HARNESS_REPOS=<repos>/);
});

test('the local server profile offers no clear of its env file', async () => {
    const tab = await mount(viewOf({ selected: 'local', screen: 'local', url: LOCAL_WEB, local: { status: 'on' } }));
    assert.throws(() => tab.button('지우기'));
    const filed = await mount(viewOf({ personFile: true }));
    await filed.click('지우기');
    assert.deepEqual(filed.sets(), [{ key: 'env.file', value: null }]);
});

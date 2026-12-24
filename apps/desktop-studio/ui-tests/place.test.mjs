import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { JSDOM } from 'jsdom';

const SCRIPT = readFileSync(new URL('../ui/studio/agent/place.js', import.meta.url), 'utf8');

const stateOf = (cloud, cloudName = null) => ({
    signedIn: true,
    connected: true,
    cloud,
    site: null,
    engine: { me: 'u1', cloudName },
});

const mount = clouds => {
    const { window } = new JSDOM('<!DOCTYPE html><body><div id="place"></div></body>', { runScripts: 'outside-only' });
    const { document } = window;
    const listed = { active: null, clouds };
    let gate = Promise.resolve();
    let lists = 0;
    window.douAgent = {
        lang: () => 'en',
        notice: () => undefined,
        fail: error => assert.fail(String(error)),
        el: (tag, props, ...children) => {
            const node = document.createElement(tag);
            for (const [name, value] of Object.entries(props || {})) {
                if (name === 'class') node.className = value;
                else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
                else if (typeof value === 'string') node.setAttribute(name, value);
            }
            node.append(...children.flat(Infinity).filter(child => child != null));
            return node;
        },
        invoke: async command => {
            if (command === 'agent_sites') return null;
            assert.equal(command, 'agent_clouds');
            lists += 1;
            await gate;
            return { ...listed };
        },
    };
    window.eval(SCRIPT);
    return {
        lists: () => lists,
        label: () => document.querySelector('#place-button strong')?.textContent,
        settle: () => new Promise(resolve => setTimeout(resolve, 0)),
        sync: state => window.douPlace.sync(state),
        enter: cloud => (listed.active = cloud),
        hold: () => {
            let release;
            gate = new Promise(resolve => (release = resolve));
            return release;
        },
    };
};

const cloud = (id, name = null) => ({ id, name, kind: 'cloud' });

test('the place button takes a cloud name the engine learns after the list, without a new list', async () => {
    const place = mount([cloud('c9')]);
    place.enter('c9');
    place.sync(stateOf('c9'));
    await place.settle();
    assert.equal(place.label(), 'c9');

    place.sync(stateOf('c9', 'Lemon'));
    assert.equal(place.label(), 'Lemon');
    assert.equal(place.lists(), 1);
});

test('the name in the list wins over the one in the status', async () => {
    const place = mount([cloud('c9', 'Listed')]);
    place.enter('c9');
    place.sync(stateOf('c9', 'Status'));
    await place.settle();
    assert.equal(place.label(), 'Listed');
});

test('a cloud just left does not take the name of the one entered while the list is on its way', async () => {
    const place = mount([cloud('c9'), cloud('c5', 'Other')]);
    place.enter('c9');
    place.sync(stateOf('c9'));
    await place.settle();

    const release = place.hold();
    place.enter('c5');
    place.sync(stateOf('c5', 'Other'));
    assert.equal(place.label(), 'c9');
    release();
    await place.settle();
    assert.equal(place.label(), 'Other');
});

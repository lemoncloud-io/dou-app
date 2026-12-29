const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const yaml = require('js-yaml');

const { CASE_TYPES, checkBook, expectedScreenId } = require('./check');

const SOURCE = 'apps/web/src/app/features/channels/pages/RoomPage.tsx';

function makeRepo() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scenario-book-'));
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    };
    const catalog = chat =>
        JSON.stringify({
            common: { close: 'Close', profile: '{{name}} profile', size: '{{value, number}} MB', one: '{{- raw}}' },
            chat: { unread_one: 'one unread', unread_other: '{{count}} unread', ...chat },
        });
    write('apps/web/public/locales/ko/translation.json', catalog({ allRead: 'read {{count}}', only: '{{who}}' }));
    write('apps/web/public/locales/en/translation.json', catalog({ allRead: 'read', only: 'someone' }));
    write(SOURCE, '');
    return { root, write };
}

function validScreen() {
    return {
        screen: {
            id: 'web.channels.room',
            kind: 'route',
            route: '/channels/:channelId/room',
            sources: [SOURCE],
            not_applicable: CASE_TYPES.filter(type => type !== 'happy').map(type => ({
                type,
                reason: 'Not part of this fixture screen.',
            })),
        },
        scenarios: [
            {
                id: 'web.channels.room.send-text',
                title: 'A sent message shows in the feed',
                type: 'happy',
                priority: 'P0',
                status: 'ready',
                actors: ['owner'],
                seed: 'chatting',
                steps: [{ actor: 'owner', do: 'send a message', target: { testid: 'composer-send' } }],
                expect: [
                    {
                        actor: 'owner',
                        target: { role: 'button', name: 't:common.close' },
                        assert: { visible: true },
                    },
                ],
            },
        ],
    };
}

function problemsOf(mutate, file = 'apps/web/scenarios/channels/room.yml') {
    const { root, write } = makeRepo();
    const doc = validScreen();
    mutate?.(doc);
    write(file, yaml.dump(doc));
    const result = checkBook({ repoRoot: root });
    fs.rmSync(root, { recursive: true, force: true });
    return result.problems.map(problem => problem.message);
}

function assertProblem(messages, pattern) {
    assert.ok(
        messages.some(message => pattern.test(message)),
        `expected ${pattern} in:\n${messages.join('\n')}`
    );
}

test('a complete screen file passes', () => {
    assert.deepEqual(problemsOf(), []);
});

test('the committed scenario book passes', () => {
    assert.deepEqual(checkBook().problems, []);
});

test('the screen id is derived from the path', () => {
    assert.equal(expectedScreenId(path.join('channels', 'room.yml')), 'web.channels.room');
    assert.equal(expectedScreenId('room.yml'), null);
    assertProblem(
        problemsOf(undefined, 'apps/web/scenarios/channels/thread.yml'),
        /does not match its path \(expected "web\.channels\.thread"\)/
    );
});

test('a case type with neither a scenario nor a waiver is reported', () => {
    const messages = problemsOf(doc => {
        doc.screen.not_applicable = doc.screen.not_applicable.filter(entry => entry.type !== 'offline');
    });
    assertProblem(messages, /case type "offline" has no scenario/);
});

test('a case type cannot be both written and waived', () => {
    const messages = problemsOf(doc => {
        doc.screen.not_applicable.push({ type: 'happy', reason: 'Listed by mistake here.' });
    });
    assertProblem(messages, /case type "happy" has scenarios and is also listed/);
});

test('a scenario id used twice is reported', () => {
    const messages = problemsOf(doc => {
        doc.scenarios.push({ ...doc.scenarios[0] });
    });
    assertProblem(messages, /scenario id "web\.channels\.room\.send-text" is used twice/);
});

test('a scenario id must start with its screen id', () => {
    const messages = problemsOf(doc => {
        doc.scenarios[0].id = 'web.channels.thread.send-text';
    });
    assertProblem(messages, /does not start with "web\.channels\.room\."/);
});

test('an i18n key missing from the catalogs is reported per language', () => {
    const messages = problemsOf(doc => {
        doc.scenarios[0].expect[0].target.name = 't:common.nope';
    });
    assertProblem(messages, /i18n key "common\.nope" is not in ko/);
    assertProblem(messages, /i18n key "common\.nope" is not in en/);
});

test('a key with text around it is refused', () => {
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].expect[0].target = { text: 't:common.close now' };
        }),
        /is not a whole i18n key/
    );
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].expect[0].target = { text: 'now t:common.nope' };
        }),
        /is not a whole i18n key/
    );
});

test('only ${run} is a placeholder', () => {
    const messages = problemsOf(doc => {
        doc.scenarios[0].steps[0].input = 'hello ${room}';
    });
    assertProblem(messages, /unknown placeholder \$\{room\}/);
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].steps[0].input = 'hello ${run';
        }),
        /unclosed placeholder/
    );
});

test('another address of a screen needs a reason and cannot repeat its route', () => {
    const also = (entry, kind) =>
        problemsOf(doc => {
            doc.screen.also_routes = [entry];
            if (kind === 'overlay') {
                doc.screen.kind = kind;
                delete doc.screen.route;
            }
        });
    const reason = 'The short address draws the same page.';
    assert.deepEqual(also({ route: '/r/:channelId', reason }), []);
    assertProblem(also({ route: '/r/:channelId' }), /^schema: /);
    assertProblem(also({ route: '/r/:channelId', reason }, 'overlay'), /^schema: /);
    assertProblem(also({ route: '/channels/:id/room', reason }), /is already a route of this screen/);
});

test('a step actor outside actors, a missing source and an unknown feature are reported', () => {
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].steps[0].actor = 'member';
        }),
        /steps uses actor "member"/
    );
    assertProblem(
        problemsOf(doc => {
            doc.screen.sources = ['apps/web/src/app/features/channels/pages/Gone.tsx'];
        }),
        /screen\.sources: ".*Gone\.tsx" is not a file/
    );
    assertProblem(
        problemsOf(doc => {
            doc.screen.id = 'web.nowhere.room';
        }, 'apps/web/scenarios/nowhere/room.yml'),
        /feature "nowhere" is not a folder/
    );
});

test('the schema refuses selectors, a ready scenario without steps, and blocked without a reason', () => {
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].steps[0].target = { selector: '.send' };
        }),
        /^schema: /
    );
    assertProblem(
        problemsOf(doc => {
            delete doc.scenarios[0].steps;
        }),
        /must have required property 'steps'/
    );
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].status = 'blocked';
        }),
        /must have required property 'blocked_by'/
    );
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].blocked_by = 'seed';
        }),
        /^schema: /
    );
});

test('a draft needs only its id, title and type', () => {
    const messages = problemsOf(doc => {
        doc.scenarios.push({
            id: 'web.channels.room.send-twice',
            title: 'Two messages keep their order',
            type: 'happy',
            status: 'draft',
        });
    });
    assert.deepEqual(messages, []);
});

function problemsOfText(text) {
    return problemsOf(doc => {
        doc.scenarios[0].expect[0].target = { text };
    });
}

test('a translated object supplies exactly the values its key takes', () => {
    for (const text of [
        { t: 'common.profile', vars: { name: 'member ${run}' } },
        { t: 'common.profile', vars: { name: '*' } },
        { t: 'common.size', vars: { value: 3 } },
        { t: 'common.one', vars: { raw: 'x' } },
        { t: 'chat.unread', vars: { count: 2 } },
        { t: 'chat.allRead', vars: { count: 2 } },
        { t: 'chat.only', vars: { who: 'x' } },
    ]) {
        assert.deepEqual(problemsOfText(text), [], JSON.stringify(text));
    }
    assert.deepEqual(
        problemsOf(doc => {
            doc.scenarios[0].expect[0] = {
                actor: 'owner',
                target: { role: 'button', name: { t: 'common.profile', vars: { name: 'a' } } },
                assert: { value: { t: 'common.size', vars: { value: 1 } } },
            };
        }),
        []
    );
});

test('a missing, extra or misspelled value and an unknown key are reported', () => {
    assertProblem(problemsOfText({ t: 'common.profile', vars: { nick: 'a' } }), /needs vars\.name/);
    assertProblem(problemsOfText({ t: 'common.profile', vars: { nick: 'a' } }), /has no \{\{nick\}\}/);
    assertProblem(problemsOfText({ t: 'common.close', vars: { name: 'a' } }), /has no \{\{name\}\}/);
    assertProblem(problemsOfText({ t: 'chat.unread', vars: { total: 1 } }), /needs vars\.count/);
    assertProblem(problemsOfText({ t: 'common.nope', vars: { name: 'a' } }), /"common\.nope" is not in ko/);
    assertProblem(problemsOfText({ t: 'common.profile', vars: { name: '${room}' } }), /unknown placeholder/);
    assertProblem(problemsOfText({ t: 't:common.profile', vars: { name: 'a' } }), /^schema: /);
    assertProblem(problemsOfText({ t: 'common.close' }), /^schema: /);
});

test('a key that takes values cannot be written as a string', () => {
    assertProblem(problemsOfText('t:common.profile'), /takes name/);
    assertProblem(problemsOfText('t:chat.unread'), /takes count/);
    assertProblem(problemsOfText('t:chat.unread_one'), /is one plural form; write "chat\.unread"/);
    assertProblem(problemsOfText({ t: 'chat.unread_other', vars: { count: 2 } }), /is one plural form/);
});

test('shared screens need no feature folder', () => {
    const shared = doc => {
        doc.screen.id = 'web.shared.room';
        doc.scenarios[0].id = 'web.shared.room.send-text';
    };
    assert.deepEqual(problemsOf(shared, 'apps/web/scenarios/shared/room.yml'), []);
});

test('checkout is set for a whole scenario, never by a step', () => {
    for (const checkout of ['none', 'web', 'web-sandbox']) {
        assert.deepEqual(
            problemsOf(doc => {
                doc.scenarios[0].studio = { checkout };
            }),
            []
        );
    }
    assertProblem(
        problemsOf(doc => {
            doc.scenarios[0].studio = { checkout: 'store' };
        }),
        /^schema: /
    );
    for (const list of ['steps', 'cleanup']) {
        assertProblem(
            problemsOf(doc => {
                doc.scenarios[0][list] = [{ actor: 'owner', do: 'switch checkout', studio: { checkout: 'none' } }];
            }),
            new RegExp(`${list} sets studio\\.checkout`)
        );
    }
});

function pushScenario(mutate) {
    return problemsOf(doc => {
        doc.scenarios[0].studio = { notify: 'inapp' };
        doc.scenarios[0].steps = [
            {
                actor: 'owner',
                do: 'receive a push',
                studio: { push: { title: 'push ${run}', body: 'hello', room: ':channelId' } },
            },
        ];
        mutate?.(doc.scenarios[0]);
    });
}

test('a step sends a test push when the scenario shows pushes in the app', () => {
    assert.deepEqual(pushScenario(), []);
    for (const push of [{ title: 'a' }, { title: 'a', room: 'no-such.room_1:2' }]) {
        assert.deepEqual(
            pushScenario(scenario => {
                scenario.steps[0].studio.push = push;
            }),
            [],
            JSON.stringify(push)
        );
    }
    assert.deepEqual(
        pushScenario(scenario => {
            scenario.cleanup = [{ actor: 'owner', do: 'restore notifications', studio: { notify: 'auto' } }];
        }),
        []
    );
});

test('a malformed push and an unknown notify mode are refused', () => {
    for (const push of [
        {},
        { title: '' },
        { title: '  ' },
        { title: 'a', room: ':roomId' },
        { title: 'a', room: 'a b' },
        { title: 'a', sender: 'b' },
    ]) {
        assertProblem(
            pushScenario(scenario => {
                scenario.steps[0].studio.push = push;
            }),
            /^schema: /
        );
    }
    assertProblem(
        pushScenario(scenario => {
            scenario.studio.notify = 'os';
        }),
        /^schema: /
    );
});

test('a push is refused outside steps and without notify inapp on the scenario', () => {
    assertProblem(
        pushScenario(scenario => {
            scenario.studio.push = { title: 'a' };
        }),
        /studio sends studio\.push/
    );
    assertProblem(
        pushScenario(scenario => {
            scenario.cleanup = [{ actor: 'owner', do: 'push again', studio: { push: { title: 'a' } } }];
        }),
        /cleanup sends studio\.push/
    );
    for (const studio of [undefined, { notify: 'auto' }]) {
        assertProblem(
            pushScenario(scenario => {
                scenario.studio = studio;
                scenario.steps[0].studio.notify = 'inapp';
            }),
            /needs notify: inapp/
        );
    }
});

test('a step cannot push after switching notifications away from the app', () => {
    assertProblem(
        pushScenario(scenario => {
            scenario.steps.unshift({ actor: 'owner', do: 'switch mode', studio: { notify: 'auto' } });
        }),
        /after a step set notify: auto/
    );
    assert.deepEqual(
        pushScenario(scenario => {
            scenario.steps.push({ actor: 'owner', do: 'switch mode', studio: { notify: 'auto' } });
        }),
        []
    );
});

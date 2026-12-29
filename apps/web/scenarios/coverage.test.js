const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const yaml = require('js-yaml');

const { CASE_TYPES } = require('./check');
const { coverBook, formatTable, parseArgs, readRoutes, screensOf } = require('./coverage');

const APP = 'apps/web/src/app';
const BOOK = 'apps/web/scenarios';
const ROOM_PAGE = `${APP}/features/channels/pages/RoomPage.tsx`;
const FILES_PAGE = `${APP}/features/channels/pages/FilesPage.tsx`;
const CHECKOUT = `${APP}/features/channels/Checkout.tsx`;
const MENU = `${APP}/features/channels/components/RoomMenu.tsx`;
const CHANNEL_ROUTES = `${APP}/features/channels/index.tsx`;
const PATHS = `${APP}/routes/paths.ts`;
const PRIVATE_ROUTES = `${APP}/routes/PrivateRoutes.tsx`;

const CODE = {
    'apps/web/public/locales/ko/translation.json': '{}',
    'apps/web/public/locales/en/translation.json': '{}',
    [PATHS]: `export const ROUTES = {
        home: '/',
        channels: {
            room: (channelId: string) => \`/channels/\${encodeURIComponent(channelId)}/room\`,
            files: (channelId: string, tab?: string) => \`/channels/\${channelId}/files\${tab ? \`?tab=\${tab}\` : ''}\`,
        },
        login: '/login',
    } as const;`,
    [PRIVATE_ROUTES]: `const ChannelRoutes = lazy(() => import('../features/channels'));
        export const privateRoutes = [{
            path: '/',
            element: <Shell />,
            children: [
                { index: true, element: <Home /> },
                { path: 'channels/*', element: withSuspense(ChannelRoutes) },
            ],
        }];`,
    [`${APP}/routes/PublicRoutes.tsx`]: `export const publicRoutes = [
        { path: ROUTES.login, element: <Login /> },
        { path: '*', element: <Navigate to={ROUTES.home} replace /> },
    ];`,
    [CHANNEL_ROUTES]: `export const ChannelRoutes = () => (
        <Routes>
            <Route path=":id/room" element={<RoomPage />} />
            {enabled && <Route path=":channelId/files" element={<FilesPage />} />}
            <Route path={CHECKOUT_ROUTE} element={<Checkout />} />
            <Route path="*" element={<Navigate to="/" />} />
        </Routes>
    );`,
    [`${APP}/features/channels/lib.ts`]: `export const CHECKOUT_ROUTE = 'checkout';`,
    [CHECKOUT]: '',
    [ROOM_PAGE]: '',
    [FILES_PAGE]: '',
    [MENU]: '',
    [`${APP}/Home.tsx`]: '',
    [`${APP}/Login.tsx`]: '',
};

function screen(id, extra) {
    return {
        screen: {
            id: `web.channels.${id}`,
            not_applicable: CASE_TYPES.filter(type => type !== 'happy').map(type => ({
                type,
                reason: 'Not part of this fixture screen.',
            })),
            ...extra,
        },
        scenarios: [
            { id: `web.channels.${id}.works`, title: 'The screen works to the end', type: 'happy', status: 'draft' },
        ],
    };
}

function fixtureBook() {
    const route = (id, address, source, extra) =>
        screen(id, { kind: 'route', route: address, sources: [source], ...extra });
    return {
        home: route('home', '/', `${APP}/Home.tsx`),
        login: route('login', '/login', `${APP}/Login.tsx`),
        room: route('room', '/channels/:channelId/room', ROOM_PAGE, { overlays: ['room-menu'] }),
        files: route('files', '/channels/:channelId/files', FILES_PAGE),
        checkout: route('checkout', '/channels/checkout', CHECKOUT),
        'room-menu': screen('room-menu', { kind: 'overlay', sources: [MENU] }),
    };
}

function inRepo(mutate, use) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scenario-coverage-'));
    const book = fixtureBook();
    const code = { ...CODE };
    mutate?.(book, code);
    const written = Object.entries(book).map(([name, doc]) => [`${BOOK}/channels/${name}.yml`, yaml.dump(doc)]);
    for (const [file, text] of [...Object.entries(code), ...written]) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    }
    try {
        return use(root);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}

const cover = mutate => inRepo(mutate, root => coverBook({ repoRoot: root }));

function assertOnlyError(result, pattern) {
    assert.equal(result.errors.length, 1, result.errors.join('\n'));
    assert.match(result.errors[0], pattern);
}

test('a book that covers every route and page has no gap', () => {
    const result = cover();
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.undeclared, []);
    assert.deepEqual([...result.candidates], []);
    assert.deepEqual(result.counts.kinds, { route: 5, overlay: 1 });
    assert.equal(result.counts.routes, 5);
    assert.equal(result.counts.pages, 2);
    assert.equal(result.counts.waived, 6 * (CASE_TYPES.length - 1));
});

test('routes come from nested, index, constant and conditional declarations, without wildcard redirects', () => {
    const { routes, unresolved } = inRepo(undefined, root => readRoutes(root));
    assert.deepEqual(unresolved, []);
    const screens = routes.filter(({ wildcard }) => !wildcard).map(({ route }) => route);
    assert.deepEqual(screens.sort(), [
        '/',
        '/channels/:channelId/files',
        '/channels/:channelId/room',
        '/channels/checkout',
        '/login',
    ]);
    assert.deepEqual(
        routes.filter(({ wildcard }) => wildcard).map(({ route }) => route),
        ['/channels/*', '/*']
    );
});

test('removing a screen file reports its route and its page', () => {
    const { errors } = cover(book => delete book.files);
    assert.equal(errors.length, 2);
    assert.match(errors[0], /^route \/channels\/:channelId\/files has no screen file/);
    assert.match(errors[1], /^page .*FilesPage\.tsx is in no screen\.sources$/);
});

test('removing an overlay file reports the screen that opens it', () => {
    const result = cover(book => delete book['room-menu']);
    assertOnlyError(
        result,
        /web\.channels\.room opens overlay "room-menu", but no overlay is web\.channels\.room-menu/
    );
    assert.deepEqual([...result.candidates], [MENU]);
});

test('an overlays entry cannot name a route screen', () => {
    const result = cover(book => {
        book.room.screen.overlays = ['room-menu', 'files'];
    });
    assertOnlyError(result, /opens overlay "files"/);
});

test('an overlay of another feature is named with its feature', () => {
    const other = overlays => (book, code) => {
        code[`${APP}/features/place/PlaceMenu.tsx`] = '';
        book['../place/place-menu'] = {
            screen: {
                ...book['room-menu'].screen,
                id: 'web.place.place-menu',
                sources: [`${APP}/features/place/PlaceMenu.tsx`],
            },
            scenarios: [{ ...book['room-menu'].scenarios[0], id: 'web.place.place-menu.works' }],
        };
        book.room.screen.overlays = overlays;
    };
    assert.deepEqual(cover(other(['room-menu', 'place.place-menu'])).errors, []);
    assertOnlyError(cover(other(['place-menu'])), /no overlay is web\.channels\.place-menu/);
});

test('an emptied case-type cell is reported', () => {
    const result = cover(book => {
        book.room.screen.not_applicable = book.room.screen.not_applicable.filter(({ type }) => type !== 'offline');
    });
    assertOnlyError(result, /web\.channels\.room has no "offline" scenario/);
    assert.equal(result.table.find(({ id }) => id === 'web.channels.room').cells.offline, '-');
});

test('a new route is reported from a route file and from paths.ts alone', () => {
    assertOnlyError(
        cover((_book, code) => {
            code[CHANNEL_ROUTES] = code[CHANNEL_ROUTES].replace(
                '<Routes>',
                '<Routes><Route path=":id/audio" element={<Audio />} />'
            );
        }),
        /^route \/channels\/:id\/audio has no screen file/
    );
    assertOnlyError(
        cover((_book, code) => {
            code[PATHS] = code[PATHS].replace("home: '/',", "home: '/', old: '/old',");
        }),
        /^route \/old has no screen file .*no route file draws it/
    );
});

function withPublicRoutes(text, extra = {}) {
    return cover((_book, code) => {
        code[`${APP}/routes/PublicRoutes.tsx`] = code[`${APP}/routes/PublicRoutes.tsx`].replace(
            '{ path: ROUTES.login',
            `${text}, { path: ROUTES.login`
        );
        Object.assign(code, extra);
    });
}

test('a new route is found however its object is written', () => {
    for (const text of [
        "{ path: '/new', Component: Fresh }",
        "{ path: '/new', lazy: () => import('./Fresh') }",
        "{ path: '/new', element }",
        "{ path: '/new', children: [{ index: true, element: <Fresh /> }] }",
    ]) {
        assertOnlyError(withPublicRoutes(text), /^route \/new has no screen file/);
    }
    const list = "export const shopRoutes = [{ path: '/new', element: <Fresh /> }];";
    for (const file of [`${APP}/features/shop/routes.tsx`, `${APP}/routes/shop/index.tsx`]) {
        assertOnlyError(withPublicRoutes('...shopRoutes', { [file]: list }), /^route \/new has no screen file/);
    }
});

test('a parent that draws a page at its own address is a route too', () => {
    const nested = "{ path: '/shop', element: <Shop />, children: [{ path: 'cart', element: <Cart /> }] }";
    const { errors } = withPublicRoutes(nested);
    assert.equal(errors.length, 2, errors.join('\n'));
    assert.match(errors[0], /^route \/shop has no/);
    assert.match(errors[1], /^route \/shop\/cart has no/);
});

test('a wildcard that draws a page needs a screen, which can claim it', () => {
    const notFound = (_book, code) => {
        code[`${APP}/routes/PublicRoutes.tsx`] = code[`${APP}/routes/PublicRoutes.tsx`].replace(
            '<Navigate to={ROUTES.home} replace />',
            '<NotFound />'
        );
    };
    assertOnlyError(cover(notFound), /^route \/\* has no screen file/);
    const claimed = cover((book, code) => {
        notFound(book, code);
        book.home.screen.also_routes = [{ route: '/*', reason: 'Any other address draws the not-found page.' }];
    });
    assert.deepEqual(claimed.errors, []);
});

test('a new page file in no sources is reported', () => {
    const result = cover((_book, code) => {
        code[`${APP}/features/channels/pages/AudioPage.tsx`] = '';
        code[`${APP}/features/channels/pages/AudioPage.test.tsx`] = '';
    });
    assertOnlyError(result, /^page .*AudioPage\.tsx is in no/);
});

test('a second address needs also_routes on the screen that serves it', () => {
    const short = (_book, code) => {
        code[PATHS] = code[PATHS].replace("home: '/',", "home: '/', short: '/r/1',");
    };
    assertOnlyError(cover(short), /^route \/r\/1 has no screen file/);
    const result = cover((book, code) => {
        short(book, code);
        book.room.screen.also_routes = [{ route: '/r/1', reason: 'The short address draws the same page.' }];
    });
    assert.deepEqual(result.errors, []);
});

test('a claimed address the code does not declare is a note, not an error', () => {
    const result = cover(book => {
        book.room.screen.also_routes = [{ route: '/gone', reason: 'The address of an earlier version.' }];
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.undeclared, ['web.channels.room claims /gone, which the code does not declare']);
});

test('a new overlay is only a candidate, by its name or by what it renders', () => {
    const sheet = `${APP}/features/channels/components/SortSheet.tsx`;
    const hint = `${APP}/features/channels/components/Hint.tsx`;
    const card = `${APP}/features/channels/components/Card.tsx`;
    const result = cover((_book, code) => {
        code[sheet] = '';
        code[hint] = 'export const Hint = () => <PopoverContent>text</PopoverContent>;';
        code[card] = 'export const Card = () => <MenuCard />;';
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual([...result.candidates], [hint, sheet]);
});

test('a route the check cannot read is an error, never skipped', () => {
    assertOnlyError(
        cover((_book, code) => {
            code[CHANNEL_ROUTES] = code[CHANNEL_ROUTES].replace(
                '<Routes>',
                '<Routes><Route path={pathFor(tab)} element={<Audio />} />'
            );
        }),
        /cannot read the route path pathFor\(tab\)/
    );
    assertOnlyError(withPublicRoutes('...makeRoutes()'), /cannot read the routes spread from makeRoutes\(\)/);
    assert.ok(
        withPublicRoutes('{ path, element: <Fresh /> }').errors.some(text => /cannot read every part/.test(text))
    );
    assertOnlyError(
        cover((_book, code) => {
            code[PRIVATE_ROUTES] = code[PRIVATE_ROUTES].replace(
                '{ index: true',
                "{ path: 'shop/*', element: <ShopRoutes /> }, { index: true"
            );
        }),
        /\/shop\/\* mounts no route component/
    );
    assertOnlyError(
        cover((_book, code) => {
            code[`${APP}/features/shop.tsx`] =
                'export const ShopRoutes = () => <Routes><Route index element={<Shop />} /></Routes>;';
        }),
        /ShopRoutes declares routes, but no route mounts it/
    );
});

test('a file the checker cannot read is an error', () => {
    const { errors } = cover(book => {
        delete book.room.screen.sources;
    });
    assert.ok(errors.some(message => /channels\/room\.yml: cannot be read/.test(message)));
});

test('statuses and unnamed blockers are counted', () => {
    const { counts } = cover(book => {
        const blocked = (id, by) => ({
            ...book.room.scenarios[0],
            id: `web.channels.room.${id}`,
            status: 'blocked',
            blocked_by: by,
            note: 'The control has no accessible name.',
        });
        book.room.scenarios.push(blocked('a', 'unnamed'), blocked('b', 'unnamed'), blocked('c', 'env'));
    });
    assert.deepEqual(counts.statuses, { draft: 6, blocked: 3 });
    assert.deepEqual(counts.blockedBy, { unnamed: 2, env: 1 });
    assert.deepEqual(counts.unnamed, { scenarios: 2, screens: 1 });
});

test('changed files name the screens whose sources hold them', () => {
    const found = inRepo(undefined, root =>
        screensOf([`./${ROOM_PAGE}`, path.join(root, MENU), 'README.md'], { repoRoot: root })
    );
    assert.deepEqual(
        found.map(({ id, because }) => [id, because]),
        [
            ['web.channels.room-menu', [MENU]],
            ['web.channels.room', [ROOM_PAGE]],
        ]
    );
});

test('the table has one row for each screen and one column for each case type', () => {
    const lines = formatTable(cover().table).split('\n');
    assert.equal(lines.length, 7);
    assert.deepEqual(lines[0].split(/\s+/), ['screen', ...CASE_TYPES]);
    assert.deepEqual(lines[1].split(/\s+/).slice(1, 3), ['1', 'n/a']);
});

test('arguments are read in both forms and an unknown one is refused', () => {
    assert.deepEqual(parseArgs([]), { table: false, changed: null });
    assert.deepEqual(parseArgs(['--table']), { table: true, changed: null });
    assert.deepEqual(parseArgs(['--changed', 'a', 'b']).changed, ['a', 'b']);
    assert.deepEqual(parseArgs(['--changed=a,b']).changed, ['a', 'b']);
    assert.throws(() => parseArgs(['--nope']), /unknown argument/);
});

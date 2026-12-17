import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '미니앱',
        lead: '이 프로필의 미니앱을 미니앱 창에서 연다. 다음에 프로필을 열면 같은 주소로 다시 연다.',
        address: '열 주소',
        addressHint: 'https://my-app.example.com 또는 http://localhost:5173',
        addressNote:
            'https 배포 주소, 또는 이 컴퓨터의 http://localhost 주소를 연다. localhost 미니앱은 검토된 앱으로 믿고 매니페스트를 읽는다.',
        params: 'params',
        paramsLead: '미니앱이 window.ChaticSubWebView.params로 받는 값이다. 열 때 넘긴다.',
        cloud: '클라우드',
        place: '플레이스',
        none: '넣지 않음',
        signedOut: '로그인하면 클라우드와 플레이스를 고를 수 있다.',
        extra: '그 밖의 값 (JSON 객체)',
        badJson: 'params는 JSON 객체다',
        open: '열기',
        reopen: '다시 열기',
        close: '닫기',
        opened: '미니앱을 열었다',
        closed: '미니앱을 닫았다',
        showing: '지금 열린 미니앱',
        notShowing: '열린 미니앱이 없다',
        inDou: 'DoU 안에서 보기',
        inDouNote: '같은 미니앱을 DoU 미니앱 탭 안에서 연다. 준비 중이다.',
        meta: '메타태그 점검',
        metaNote: '미니앱의 메타태그와 매니페스트를 점검한다. 준비 중이다.',
        needAddress: '열 주소를 적는다',
    },
    en: {
        title: 'Mini-app',
        lead: "Open this profile's mini-app in the mini-app window. The next time the profile opens, the same address opens again.",
        address: 'Address',
        addressHint: 'https://my-app.example.com or http://localhost:5173',
        addressNote:
            'Opens a deployed https address, or an http://localhost address on this computer. A localhost mini-app is trusted as a reviewed app, so its manifest is read.',
        params: 'params',
        paramsLead: 'What the mini-app reads as window.ChaticSubWebView.params. Sent when it opens.',
        cloud: 'Cloud',
        place: 'Place',
        none: 'Leave out',
        signedOut: 'Sign in to choose a cloud and a place.',
        extra: 'Other values (a JSON object)',
        badJson: 'params are a JSON object',
        open: 'Open',
        reopen: 'Open again',
        close: 'Close',
        opened: 'Opened the mini-app',
        closed: 'Closed the mini-app',
        showing: 'Open now',
        notShowing: 'No mini-app is open',
        inDou: 'View inside DoU',
        inDouNote: 'Opens the same mini-app in the DoU mini-app tab. Coming later.',
        meta: 'Meta tag check',
        metaNote: "Checks the mini-app's meta tags and manifest. Coming later.",
        needAddress: 'Enter an address',
    },
};

const draft = { profile: null, source: '', cloudId: '', siteId: '', extra: '{}' };

const split = params => {
    const { cloudId = '', siteId = '', ...rest } = params || {};
    return { cloudId: String(cloudId), siteId: String(siteId), extra: JSON.stringify(rest, null, 2) };
};

export const paramsOf = ({ cloudId, siteId, extra }) => {
    let rest;
    try {
        rest = JSON.parse(extra.trim() || '{}');
    } catch {
        return null;
    }
    if (!rest || typeof rest !== 'object' || Array.isArray(rest)) return null;
    return { ...rest, ...(cloudId ? { cloudId } : {}), ...(siteId ? { siteId } : {}) };
};

const lists = async invoke => {
    try {
        const [clouds, sites] = await Promise.all([invoke('agent_clouds'), invoke('agent_sites').catch(() => null)]);
        return { clouds: clouds?.clouds || [], sites: sites?.sites || [] };
    } catch {
        return null;
    }
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const [view, choices] = await Promise.all([k.invoke('studio_mini_app'), lists(k.invoke)]);
    const key = view.source ?? '';
    if (draft.profile !== key) {
        Object.assign(draft, { profile: key, source: view.source || '' }, split(view.params));
    }

    const address = el('input', {
        type: 'text',
        class: 'filter-input wide',
        spellcheck: 'false',
        placeholder: T.addressHint,
        'aria-label': T.address,
        value: draft.source,
        oninput: () => {
            draft.source = address.value;
        },
    });
    const extra = el('textarea', {
        class: 'filter-input wide code',
        rows: '4',
        spellcheck: 'false',
        'aria-label': T.extra,
        oninput: () => {
            draft.extra = extra.value;
        },
    });
    extra.value = draft.extra;

    const select = (label, options, chosen, onPick) =>
        el(
            'select',
            { 'aria-label': label, onchange: event => onPick(event.target.value) },
            [['', T.none], ...options].map(([value, name]) =>
                el('option', { value, ...(value === chosen ? { selected: true } : {}) }, name)
            )
        );

    const open = () => {
        const source = draft.source.trim();
        if (!source) return k.fail(T.needAddress);
        const params = paramsOf(draft);
        if (!params) return k.fail(T.badJson);
        return k
            .invoke('studio_mini_app_open', { source, params })
            .then(() => {
                draft.profile = null;
                context.notice(T.opened);
                return render(container, context);
            })
            .catch(k.fail);
    };
    const close = () =>
        k
            .invoke('studio_mini_app_close')
            .then(() => {
                context.notice(T.closed);
                return render(container, context);
            })
            .catch(k.fail);

    const shown = view.view;
    const pickers = choices
        ? [
              k.line(
                  T.cloud,
                  null,
                  select(
                      T.cloud,
                      choices.clouds.map(cloud => [String(cloud.id), cloud.name || String(cloud.id)]),
                      draft.cloudId,
                      value => {
                          draft.cloudId = value;
                      }
                  )
              ),
              k.line(
                  T.place,
                  null,
                  select(
                      T.place,
                      choices.sites.map(site => [String(site.id), site.name || String(site.id)]),
                      draft.siteId,
                      value => {
                          draft.siteId = value;
                      }
                  )
              ),
          ]
        : [el('p', { class: 'note muted' }, T.signedOut)];

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.address),
        address,
        el('p', { class: 'note muted' }, T.addressNote),
        el('h2', {}, T.params),
        el('p', { class: 'note muted' }, T.paramsLead),
        el('div', { class: 'card' }, ...pickers),
        el('label', { class: 'field' }, el('span', {}, T.extra), extra),
        el(
            'div',
            { class: 'row' },
            el('button', { type: 'button', class: 'action primary', onclick: open }, shown ? T.reopen : T.open),
            shown ? el('button', { type: 'button', class: 'action', onclick: close }, T.close) : null
        ),
        el(
            'div',
            { class: 'card' },
            k.line(T.showing, shown ? `${shown.url} · ${shown.trust}` : T.notShowing, null),
            k.line(
                T.inDou,
                T.inDouNote,
                k.sw(T.inDou, false, () => undefined, true)
            ),
            k.line(T.meta, T.metaNote, null)
        )
    );
};

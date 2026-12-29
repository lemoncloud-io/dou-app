import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '알림',
        lead: '푸시를 띄우는 방식을 정하고 테스트 푸시를 보낸다. 실제 푸시와 같은 경로를 탄다.',
        mode: '전달 방식',
        modes: { auto: '자동', inapp: '인앱', os: 'OS', off: '끔' },
        hints: {
            auto: '창이 앞에 있으면 인앱 배너, 아니면 OS 알림',
            inapp: '항상 앱 안 인앱 배너로',
            os: '항상 OS 알림으로',
            off: '받기만 하고 띄우지 않는다 (로그만)',
        },
        test: '테스트 푸시',
        pushTitle: '제목',
        body: '본문',
        room: '방 ID (누르면 이 방으로)',
        cid: '클라우드 ID (cid)',
        sid: '플레이스 ID (sid)',
        send: '보내기',
        sent: route =>
            ({ inapp: '인앱 배너로 보냈다', os: 'OS 알림으로 보냈다', off: '알림이 꺼져 있어 로그에만 남겼다' })[
                route
            ] || route,
        sentWhileOff: 'OS 알림으로 보냈지만 macOS에서 알림이 꺼져 있다',
        osOff: 'macOS에서 DoU Studio 알림이 꺼져 있다. OS 알림이 보이지 않는다.',
        openSettings: '시스템 설정 열기',
        needTitle: '제목을 입력해야 한다',
        recent: '최근 수신',
        none: '아직 받은 푸시가 없다',
        routes: { inapp: '인앱', os: 'OS', off: '끔' },
        testTag: '테스트',
        realTag: '실제',
        restart: '전달 방식은 앱을 다시 켜면 자동으로 돌아간다.',
    },
    en: {
        title: 'Notifications',
        lead: 'Choose how pushes show and send a test push. It takes the same path as a real one.',
        mode: 'Delivery',
        modes: { auto: 'Auto', inapp: 'In-app', os: 'OS', off: 'Off' },
        hints: {
            auto: 'In-app banner when the window is in front, otherwise an OS notification',
            inapp: 'Always an in-app banner',
            os: 'Always an OS notification',
            off: 'Received but not shown (log only)',
        },
        test: 'Test push',
        pushTitle: 'Title',
        body: 'Body',
        room: 'Room ID (a tap opens it)',
        cid: 'Cloud ID (cid)',
        sid: 'Place ID (sid)',
        send: 'Send',
        sent: route =>
            ({
                inapp: 'Sent as an in-app banner',
                os: 'Sent as an OS notification',
                off: 'Notifications are off, so it was only logged',
            })[route] || route,
        sentWhileOff: 'Sent as an OS notification, but notifications are off in macOS',
        osOff: 'Notifications for DoU Studio are off in macOS, so OS notifications do not show.',
        openSettings: 'Open System Settings',
        needTitle: 'Add a title',
        recent: 'Recent',
        none: 'No pushes yet',
        routes: { inapp: 'in-app', os: 'OS', off: 'off' },
        testTag: 'test',
        realTag: 'real',
        restart: 'Delivery goes back to Auto when the app restarts.',
    },
};

const draft = { title: '', body: '', roomId: '', cid: '', sid: '' };

const time = (at, lang) =>
    new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

const warnsOsOff = view => view.osNotifications === 'off' && ['auto', 'os'].includes(view.state.notify.mode);

let shown = null;
let listening = false;
const listenForReturn = invoke => {
    if (listening) return;
    listening = true;
    invoke('plugin:event|listen', {
        event: 'tauri://focus',
        target: { kind: 'Any' },
        handler: window.__TAURI_INTERNALS__.transformCallback(() => shown?.()),
    }).catch(() => {
        listening = false;
    });
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const mode = view.state.notify.mode;
    const readPushes = async () => {
        const page = await k.invoke('studio_events', { cursor: 0 }).catch(() => ({ events: [] }));
        return page.events
            .filter(e => e.kind === 'push')
            .slice(-8)
            .reverse();
    };
    const pushes = await readPushes();

    const input = (name, label) => {
        const node = el('input', {
            type: 'text',
            spellcheck: 'false',
            value: draft[name],
            oninput: () => {
                draft[name] = node.value;
            },
        });
        return el('label', { class: 'field' }, el('span', {}, label), node);
    };

    const send = () => {
        if (!draft.title.trim()) {
            context.notice(T.needTitle, true);
            return;
        }
        const clean = value => (value.trim() ? value.trim() : null);
        k.invoke('studio_push', {
            title: draft.title.trim(),
            body: clean(draft.body),
            roomId: clean(draft.roomId),
            cid: clean(draft.cid),
            sid: clean(draft.sid),
        })
            .then(result => {
                context.notice(result.osNotifications === 'off' ? T.sentWhileOff : T.sent(result.delivered));
                render(container, context);
            })
            .catch(k.fail);
    };

    const openSettings = () => k.invoke('studio_notification_settings').catch(k.fail);
    const osNotice = off =>
        off
            ? [
                  el(
                      'div',
                      { class: 'banner warn', role: 'status' },
                      el('p', {}, T.osOff),
                      el('button', { type: 'button', class: 'action', onclick: openSettings }, T.openSettings)
                  ),
              ]
            : [];
    const recent = list =>
        list.length === 0
            ? el('p', { class: 'empty' }, T.none)
            : el(
                  'ul',
                  { class: 'card log-list' },
                  list.map(entry =>
                      el(
                          'li',
                          {},
                          el('span', { class: 'at' }, time(entry.at, k.lang)),
                          el('span', { class: 'tag on' }, entry.data.test ? T.testTag : T.realTag),
                          el('span', { class: 'what' }, entry.data.title || '—'),
                          el('span', { class: 'tag' }, T.routes[entry.data.route] || entry.data.route)
                      )
                  )
              );

    let warned = warnsOsOff(view);
    const noticeSlot = el('div', {}, osNotice(warned));
    const recentSlot = el('div', {}, recent(pushes));
    shown = async () => {
        if (!k.live(noticeSlot)) return;
        const [now, list] = await Promise.all([k.get(), readPushes()]).catch(() => []);
        if (!now || !k.live(noticeSlot)) return;
        if (warnsOsOff(now) !== warned) {
            warned = !warned;
            noticeSlot.replaceChildren(...osNotice(warned));
        }
        recentSlot.replaceChildren(recent(list));
    };
    listenForReturn(k.invoke);

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.mode),
        k.seg(T.mode, Object.entries(T.modes), mode, value => k.quietSet('notify.mode', value)),
        el('p', { class: 'note muted' }, T.hints[mode]),
        noticeSlot,
        el('p', { class: 'note muted' }, T.restart),
        el('h2', {}, T.test),
        el(
            'div',
            { class: 'card form' },
            input('title', T.pushTitle),
            input('body', T.body),
            input('roomId', T.room),
            el('div', { class: 'pair-fields' }, input('cid', T.cid), input('sid', T.sid)),
            el(
                'div',
                { class: 'row' },
                el('button', { type: 'button', class: 'action primary', onclick: send }, T.send)
            )
        ),
        el('h2', {}, T.recent),
        recentSlot
    );
};

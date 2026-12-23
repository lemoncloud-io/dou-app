import { kit } from './kit.js';
import { miniApp, readDraft, saveDraft } from './deployDraft.js';

const TEXT = {
    ko: {
        title: '키',
        lead: '내 접속 키를 클라우드별로 본다. 배포할 클라우드의 키를 고르면 그 키의 AWS 프로필을 만들고 배포 탭이 쓴다. 키 값은 화면에 나오지 않는다.',
        reload: '다시 읽기',
        none: '접속 키가 없다. 클라우드 소유자에게 DoU 앱에서 접속 키를 받는다.',
        cloudOff: '이 클라우드는 접속 키를 쓰지 않는다',
        unreadable: '읽지 못했다',
        use: '이 키로 배포',
        using: '배포에 쓰는 키',
        used: profile => `AWS 프로필 ${profile}을 만들었다. 배포 탭에서 쓴다.`,
        expires: '만료',
        expired: '만료됨',
        noExpiry: '만료 없음',
        createApps: '새 앱 만들기',
        apps: '앱별 권한',
        noApps: '앱 권한 없음',
        status: { active: '사용 중', revoked: '폐기됨', expired: '만료됨', disabled: '꺼짐' },
        perms: { read: '읽기', edit: '고치기', delete: '지우기' },
        chosen: (cloud, profile) => `배포할 클라우드: ${cloud} · AWS 프로필 ${profile}`,
        notChosen: '아직 배포할 클라우드를 고르지 않았다',
    },
    en: {
        title: 'Keys',
        lead: "Your access keys, per cloud. Choose the key of the cloud to deploy to: it writes that key's AWS profile, which the Deploy tab uses. Key values are never shown.",
        reload: 'Reload',
        none: "You have no access key. Ask the cloud's owner for one in the DoU app.",
        cloudOff: 'This cloud does not use access keys',
        unreadable: 'Could not read',
        use: 'Deploy with this key',
        using: 'Deploying with this key',
        used: profile => `Wrote the AWS profile ${profile}. The Deploy tab uses it.`,
        expires: 'Expires',
        expired: 'Expired',
        noExpiry: 'No expiry',
        createApps: 'Create apps',
        apps: 'Per-app permissions',
        noApps: 'No app permissions',
        status: { active: 'Active', revoked: 'Revoked', expired: 'Expired', disabled: 'Off' },
        perms: { read: 'read', edit: 'edit', delete: 'delete' },
        chosen: (cloud, profile) => `Deploying to ${cloud} with the AWS profile ${profile}`,
        notChosen: 'No cloud chosen to deploy to yet',
    },
};

export const grantRows = listed =>
    (listed?.clouds ?? []).map(cloud => ({
        cloudId: String(cloud.cloudId),
        name: cloud.name || String(cloud.cloudId),
        enabled: cloud.enabled === true,
        error: cloud.error ?? null,
        grants: (cloud.grants ?? []).map(grant => ({
            id: String(grant.id),
            name: grant.name || String(grant.id),
            status: grant.status,
            active: grant.status === 'active',
            expiresAt: grant.expiresAt ?? null,
            canCreateApps: grant.canCreateApps === true,
            apps: (grant.apps ?? []).map(({ app, perms }) => ({ app, perms: [...(perms ?? [])] })),
        })),
    }));

export const expiryText = (T, iso, now = Date.now()) => {
    if (!iso) return T.noExpiry;
    const at = Date.parse(iso);
    if (Number.isNaN(at)) return T.noExpiry;
    if (at <= now) return T.expired;
    return `${T.expires} ${new Date(at).toLocaleString()}`;
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const profile = context.profile?.() ?? '';
    const draft = readDraft(profile);
    const listed = await miniApp(k.invoke, 'dou/mini-app/grants').catch(error => {
        k.fail(error);
        return null;
    });
    const rows = grantRows(listed);

    const use = (cloudId, grantId) =>
        miniApp(k.invoke, 'dou/mini-app/grant/use', { cloudId, grantId })
            .then(result => {
                saveDraft(profile, { cloudId, grantId, awsProfile: result.profile });
                context.notice(T.used(result.profile));
                return render(container, context);
            })
            .catch(k.fail);

    const perms = app => `${app.app} (${app.perms.map(p => T.perms[p] || p).join(', ') || '-'})`;

    const grantLine = (cloud, grant) => {
        const chosen = draft.cloudId === cloud.cloudId && draft.grantId === grant.id && draft.awsProfile;
        const badges = [
            el('span', { class: `badge ${grant.active ? 'ok' : 'bad'}` }, T.status[grant.status] || grant.status),
            grant.canCreateApps ? el('span', { class: 'badge' }, T.createApps) : null,
        ];
        const desc = [
            expiryText(T, grant.expiresAt),
            `${T.apps}: ${grant.apps.length ? grant.apps.map(perms).join(' · ') : T.noApps}`,
        ].join(' — ');
        const control = grant.active
            ? el(
                  'button',
                  {
                      type: 'button',
                      class: chosen ? 'action' : 'action primary',
                      onclick: () => use(cloud.cloudId, grant.id),
                  },
                  chosen ? T.using : T.use
              )
            : null;
        return k.line(grant.name, desc, el('div', { class: 'grant-actions' }, ...badges, control));
    };

    const cards = rows.map(cloud =>
        el(
            'div',
            { class: 'card key-list' },
            k.line(
                cloud.name,
                cloud.error ? `${T.unreadable}: ${cloud.error}` : cloud.enabled ? cloud.cloudId : T.cloudOff,
                null
            ),
            ...cloud.grants.map(grant => grantLine(cloud, grant))
        )
    );
    const any = rows.some(cloud => cloud.grants.length > 0);
    const chosenCloud = rows.find(cloud => cloud.cloudId === draft.cloudId);

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el(
            'p',
            { class: 'note muted' },
            draft.awsProfile ? T.chosen(chosenCloud?.name || draft.cloudId, draft.awsProfile) : T.notChosen
        ),
        ...(listed && !any ? [el('p', { class: 'empty' }, T.none)] : []),
        ...cards,
        el(
            'div',
            { class: 'row' },
            el('button', { type: 'button', class: 'action', onclick: () => render(container, context) }, T.reload)
        )
    );
};

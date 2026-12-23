import { kit } from './kit.js';
import { DEPLOY_STAGES, errorCode, miniApp, readDraft, saveDraft } from './deployDraft.js';

const TEXT = {
    ko: {
        title: '배포',
        lead: '빌드 결과 폴더를 묶어 클라우드의 공유 사이트에 올린다. 빌드는 하지 않는다. Claude의 mini_app_deploy와 같은 엔진 명령을 탄다.',
        folder: '빌드 결과 폴더',
        folderHint: 'index.html이 든 폴더 (예: dist)',
        pick: '고르기',
        project: '프로젝트 이름',
        projectHint: 'a-z, 0-9, - 로 2 ~ 39자',
        stage: '스테이지',
        stageNote: { dev: 'dev 설치본에 올린다', prod: 'prod 설치본에 올린다. 공개 주소가 바로 바뀐다' },
        awsProfile: 'AWS 프로필',
        awsProfileHint: '키 탭에서 고르면 채워진다',
        deploy: '배포',
        deploying: '배포 중',
        replace: '덮어쓰고 다시 배포',
        resume: '영수증으로 이어 하기',
        need: {
            folder: '빌드 결과 폴더를 고른다',
            project: '프로젝트 이름을 적는다',
            awsProfile: '키 탭에서 배포할 클라우드의 키를 고른다',
        },
        packed: p => `파일 ${p.files}개 · zip ${p.zipBytes}바이트 (한 요청 한도 ${p.requestLimitBytes}바이트)`,
        steps: {
            input: '입력',
            pack: '묶기',
            credentials: '자격',
            find: '찾기',
            check: '점검',
            upload: '올리기',
        },
        url: '결과 주소',
        receipt: '영수증',
        state: { running: '진행 중', completed: '완료', failed: '실패', unknown: '결과 모름' },
        by: { person: '사람', agent: '에이전트' },
        history: '이전 배포',
        historyNone: '아직 배포가 없다',
        reload: '다시 읽기',
        unknownNote: '결과를 모른다. 처음부터 다시 배포하지 말고 영수증으로 한 번 이어 한다.',
        takenNote: '그 주소에 다른 배포의 페이지가 있다. 덮어써도 되는지 확인한 뒤 덮어쓴다.',
    },
    en: {
        title: 'Deploy',
        lead: "Pack a build output folder and put it on the cloud's shared site. It does not build. It runs the same engine command as Claude's mini_app_deploy.",
        folder: 'Build output folder',
        folderHint: 'The folder that holds index.html (for example dist)',
        pick: 'Choose',
        project: 'Project name',
        projectHint: '2 to 39 of a-z, 0-9 and -',
        stage: 'Stage',
        stageNote: {
            dev: 'Deploys to the dev installer',
            prod: 'Deploys to the prod installer; the public address changes at once',
        },
        awsProfile: 'AWS profile',
        awsProfileHint: 'Filled in when you choose a key in the Keys tab',
        deploy: 'Deploy',
        deploying: 'Deploying',
        replace: 'Replace and deploy again',
        resume: 'Resume with the receipt',
        need: {
            folder: 'Choose the build output folder',
            project: 'Enter a project name',
            awsProfile: 'Choose the key of the cloud to deploy to in the Keys tab',
        },
        packed: p => `${p.files} files · zip ${p.zipBytes} bytes (request limit ${p.requestLimitBytes} bytes)`,
        steps: {
            input: 'Input',
            pack: 'Pack',
            credentials: 'Credentials',
            find: 'Find',
            check: 'Check',
            upload: 'Upload',
        },
        url: 'Address',
        receipt: 'Receipt',
        state: { running: 'Running', completed: 'Completed', failed: 'Failed', unknown: 'Outcome unknown' },
        by: { person: 'Person', agent: 'Agent' },
        history: 'Earlier deploys',
        historyNone: 'No deploys yet',
        reload: 'Reload',
        unknownNote: 'The outcome is unknown. Do not deploy again from scratch; resume once with the receipt.',
        takenNote: 'A page of another deploy is at that address. Make sure it may go, then replace it.',
    },
};

export const STEPS = ['input', 'pack', 'credentials', 'find', 'check', 'upload'];

export const stepStates = run => {
    if (!run) return STEPS.map(step => ({ step, state: 'todo' }));
    const at = STEPS.indexOf(run.step ?? 'input');
    return STEPS.map((step, index) => {
        if (run.state === 'completed') return { step, state: 'done' };
        if (index < at) return { step, state: 'done' };
        if (index > at) return { step, state: 'todo' };
        return { step, state: run.state === 'running' ? 'now' : 'failed' };
    });
};

export const deployParams = (draft, extra = {}) => {
    const folder = draft.folder.trim();
    const project = draft.project.trim();
    const awsProfile = draft.awsProfile.trim();
    if (!folder) return { missing: 'folder' };
    if (!project) return { missing: 'project' };
    if (!awsProfile) return { missing: 'awsProfile' };
    return { params: { folder, project, awsProfile, stage: draft.stage, ...extra } };
};

export const isOpen = run => run?.state === 'running';

export const runToShow = (liveId, runs = []) => liveId ?? runs.find(isOpen)?.id ?? null;

const POLL_MS = 1000;
const live = new Map();
let timer = null;

const busyTyping = container => {
    const focused = document.activeElement;
    return Boolean(focused && container.contains(focused) && /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName));
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const profile = context.profile?.() ?? '';
    let draft = readDraft(profile);
    const keep = change => {
        draft = saveDraft(profile, change);
    };
    const call = (method, params) => miniApp(k.invoke, method, params);
    const listed = await call('dou/mini-app/deploys', { limit: 20 }).catch(() => ({ runs: [] }));
    const runId = runToShow(live.get(profile), listed.runs);
    const shown = runId ? await call('dou/mini-app/deploy/status', { id: runId }).catch(() => null) : null;
    const again = () => render(container, context);
    const tick = () => {
        if (!k.live(container)) return;
        if (document.hidden || busyTyping(container)) {
            timer = setTimeout(tick, POLL_MS);
            return;
        }
        again();
    };
    const watch = run => {
        live.set(profile, run.id);
        clearTimeout(timer);
        if (isOpen(run)) timer = setTimeout(tick, POLL_MS);
    };
    if (shown) watch(shown);

    const input = (label, hint, key) => {
        const node = el('input', {
            type: 'text',
            class: 'filter-input wide',
            spellcheck: 'false',
            placeholder: hint,
            'aria-label': label,
            value: draft[key],
            oninput: () => keep({ [key]: node.value }),
        });
        return node;
    };
    const folder = input(T.folder, T.folderHint, 'folder');
    const pickFolder = () =>
        window.__TAURI_INTERNALS__
            .invoke('plugin:dialog|open', { options: { title: T.folder, multiple: false, directory: true } })
            .then(path => {
                if (typeof path !== 'string') return;
                folder.value = path;
                keep({ folder: path });
            })
            .catch(k.fail);

    const start = async (extra = {}) => {
        const { params, missing } = deployParams(draft, extra);
        if (missing) return k.fail(T.need[missing]);
        try {
            const packed = await call('dou/mini-app/pack', { folder: params.folder });
            context.notice(T.packed(packed));
            const { run } = await call('dou/mini-app/deploy', params);
            watch(run);
        } catch (error) {
            k.fail(error);
            if (errorCode(error) === 'busy') return again();
        }
        return again();
    };

    const steps = el(
        'ol',
        { class: 'card log-list' },
        stepStates(shown).map(({ step, state }) =>
            el(
                'li',
                {},
                el(
                    'span',
                    {
                        class: `badge ${state === 'done' ? 'ok' : state === 'failed' ? 'bad' : state === 'now' ? 'warn' : ''}`,
                    },
                    T.steps[step]
                )
            )
        )
    );

    const outcome = shown
        ? el(
              'div',
              { class: 'card deploy-outcome' },
              k.line(T.state[shown.state] || shown.state, shown.message, null),
              shown.url ? k.line(T.url, null, el('code', {}, shown.url)) : null,
              shown.receipt ? k.line(T.receipt, null, el('code', {}, shown.receipt)) : null,
              shown.reason === 'name-taken'
                  ? k.line(
                        T.takenNote,
                        null,
                        el(
                            'button',
                            { type: 'button', class: 'action', onclick: () => start({ replace: true }) },
                            T.replace
                        )
                    )
                  : null,
              shown.state === 'unknown' && shown.receipt
                  ? k.line(
                        T.unknownNote,
                        null,
                        el(
                            'button',
                            { type: 'button', class: 'action', onclick: () => start({ resume: shown.receipt }) },
                            T.resume
                        )
                    )
                  : null
          )
        : null;

    const runs = listed.runs ?? [];
    const history = runs.length
        ? el(
              'ul',
              { class: 'card log-list runs' },
              runs.map(run =>
                  el(
                      'li',
                      {},
                      el('span', { class: 'at' }, new Date(run.startedAt).toLocaleString()),
                      el('span', { class: 'badge' }, T.by[run.by] || run.by),
                      el(
                          'span',
                          {
                              class: `badge ${run.state === 'completed' ? 'ok' : run.state === 'running' ? 'warn' : 'bad'}`,
                          },
                          T.state[run.state] || run.state
                      ),
                      el(
                          'code',
                          { class: 'what' },
                          [run.project, run.stage, run.url || run.reason].filter(Boolean).join(' · ')
                      )
                  )
              )
          )
        : el('p', { class: 'empty' }, T.historyNone);

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.folder),
        el(
            'div',
            { class: 'row folder-picker' },
            folder,
            el('button', { type: 'button', class: 'action', onclick: pickFolder }, T.pick)
        ),
        el(
            'div',
            { class: 'card' },
            k.line(T.project, null, input(T.project, T.projectHint, 'project')),
            k.line(
                T.stage,
                T.stageNote[draft.stage],
                k.seg(
                    T.stage,
                    DEPLOY_STAGES.map(stage => [stage, stage]),
                    draft.stage,
                    stage => {
                        keep({ stage });
                        again();
                    }
                )
            ),
            k.line(T.awsProfile, T.awsProfileHint, input(T.awsProfile, T.awsProfileHint, 'awsProfile'))
        ),
        el(
            'div',
            { class: 'row' },
            el(
                'button',
                { type: 'button', class: 'action primary', disabled: isOpen(shown), onclick: () => start() },
                isOpen(shown) ? T.deploying : T.deploy
            )
        ),
        steps,
        ...(outcome ? [outcome] : []),
        el('h2', {}, T.history),
        history,
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'action', onclick: again }, T.reload))
    );
};

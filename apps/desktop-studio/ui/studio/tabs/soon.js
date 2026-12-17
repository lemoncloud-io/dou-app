import { kit } from './kit.js';

const TEXT = {
    ko: {
        soon: '준비 중',
        tabs: {
            permissions: {
                title: '권한',
                lead: '미니앱이 쓰는 권한(사용자 키, 마이크 같은 기기 권한)을 보고 고른다.',
                later: '매니페스트의 권한을 읽고 이 프로필의 답을 보여 준다. 엔진 명령이 들어오면 연다.',
            },
            keys: {
                title: '키',
                lead: '미니앱이 DoU 서버를 부를 때 쓰는 접속 키를 만든다.',
                later: '키 발급과 폐기를 이 탭에서 한다. 엔진 명령이 들어오면 연다.',
            },
            deploy: {
                title: '배포',
                lead: '빌드와 배포를 버튼 하나로 돌린다.',
                later: '엔진 배포 명령이 들어오면 연다.',
            },
            register: {
                title: '등록',
                lead: '배포한 미니앱을 클라우드에 등록해 달라고 요청한다.',
                later: '등록 요청과 그 상태를 이 탭에서 본다. 엔진 명령이 들어오면 연다.',
            },
        },
    },
    en: {
        soon: 'Coming later',
        tabs: {
            permissions: {
                title: 'Permissions',
                lead: 'See and choose what the mini-app may use: the user key and device permissions such as the microphone.',
                later: "Reads the manifest's permissions and shows this profile's answers. Opens once the engine command lands.",
            },
            keys: {
                title: 'Keys',
                lead: 'Make the access keys the mini-app uses to call the DoU servers.',
                later: 'Issue and revoke keys here. Opens once the engine command lands.',
            },
            deploy: {
                title: 'Deploy',
                lead: 'Build and deploy with one button.',
                later: 'Opens once the engine deploy command lands.',
            },
            register: {
                title: 'Register',
                lead: 'Ask for the deployed mini-app to be registered in a cloud.',
                later: 'Send the request and follow its state here. Opens once the engine command lands.',
            },
        },
    },
};

export const SOON_TABS = ['permissions', 'keys', 'deploy', 'register'];

export const tab = id => ({
    render: async (container, context) => {
        const k = kit(context);
        const T = k.pick(TEXT);
        const text = T.tabs[id];
        container.replaceChildren(
            ...k.head(text.title, text.lead),
            k.el('div', { class: 'card' }, k.line(T.soon, text.later, k.el('span', { class: 'badge' }, T.soon)))
        );
    },
});

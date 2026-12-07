const TEXT = {
    ko: {
        soon: '아직 쓸 수 없어요. 다음 변경에서 추가돼요.',
        tabs: {
            screen: ['화면', '기기 크기, 확대, 기기 테마로 앱이 보이는 모습을 바꿔요.'],
            theme: ['테마', '앱의 디자인 토큰을 덮어써서 색과 모양을 바꿔 봐요.'],
            app: ['앱 설정', '앱의 테마, 언어, 디버그 토글과 결제 방식을 바꿔요.'],
            env: ['환경', '어떤 웹을 어느 서버로 띄우는지 정해요.'],
            notify: ['알림', '푸시를 받는 방식과 띄우는 방식을 정하고 테스트 푸시를 보내요.'],
            net: ['네트워크', '느린 망, 끊김, 오류를 재현해요.'],
            logs: ['로그', '셸, 웹뷰, dou 로그를 실시간으로 봐요.'],
        },
    },
    en: {
        soon: 'Not available yet. It comes in a later change.',
        tabs: {
            screen: ['Screen', 'Change the device size, zoom and device theme the app is shown in.'],
            theme: ['Theme', "Override the app's design tokens to try colours and shapes."],
            app: ['App settings', "Change the app's theme, language, debug toggles and checkout."],
            env: ['Environment', 'Choose which web runs against which server.'],
            notify: ['Notifications', 'Choose how pushes arrive and show, and send a test push.'],
            net: ['Network', 'Reproduce slow networks, drops and errors.'],
            logs: ['Logs', 'Follow the shell, webview and dou logs live.'],
        },
    },
};

export const soon = (container, context, id) => {
    const text = TEXT[context.lang()] || TEXT.en;
    const [title, lead] = text.tabs[id];
    const { el } = context;
    container.replaceChildren(
        el('h1', { class: 'page-title' }, title),
        el('p', { class: 'lead' }, lead),
        el('p', { class: 'empty soon' }, text.soon)
    );
};

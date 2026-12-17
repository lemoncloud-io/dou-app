> English: [README.md](./README.md) — 영어판이 정본입니다. 두 판이 다르면 영어판을 따르세요.

# chatic-apps-devtools

Chatic 앱 페이지(`chatic-apps-sdk`로 만든 미니앱)의 시작 도구이자 검증기입니다. 작성자는 `init`으로 바로 도는
프로젝트를 만들어 시작하고, 페이지를 넘기기 전에 명령 하나, `verify`를 돌립니다. 페이지를 점검하고, 빌드한 페이지를 앱
대역 위에서 시험해 본 뒤, 무엇이 문제이고 어떻게 고치는지 쉬운 말로 알려 줍니다. 이 패키지는 페이지의 일부가 아니며,
페이지의 런타임 의존성은 여전히 SDK 하나뿐입니다.

## `init`

터미널에서, 프로젝트를 둘 폴더에서:

```bash
npx @lemoncloud/chatic-apps-devtools init my-quiz
```

묻는 것은 하나, 화면에 보일 미니앱 이름입니다(Enter면 폴더 이름). 기술적인 것은 묻지 않습니다: 페이지가 하는 일,
화면, 권한은 그다음 AI 도구와 정하고, AI가 `index.html`의 메타태그를 고칩니다. `init`을 친 것이 설치 동의이므로, 이어서
`npm install`을 돌리고 페이지를 한 번 빌드해 검증한 뒤 두 줄로 끝납니다: `cd my-quiz`, 그리고 "이 폴더에서 AI 도구를
열고 시작해 줘라고 말하세요".

만드는 것:

| 파일                                 | 무엇인가                                                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                       | `init`과 같이 온 버전의 SDK와 이 패키지, Vite와 TypeScript를 고정 버전으로. 스크립트 `dev` · `build` · `verify` · `bundle` |
| `index.html`                         | 페이지와 [메타태그](#페이지의-메타태그): 이름, 자리 글 설명, 아이콘, 권한 없음, `clean`, `portrait`                        |
| `public/icon.png`                    | 180×180 자리 아이콘. `icon`과 `apple-touch-icon`이 같이 가리킨다. 그림만 바꾸고 이름은 그대로 둔다                         |
| `tsconfig.json` · `vite.config.ts`   | Vite 프로젝트. `vite.config.ts`는 상대 경로(`base: './'`)로 빌드하고, 앱에서 시험하도록 `.trycloudflare.com`을 허용한다    |
| `src/main.ts` · `src/mockData.ts`    | 연결하고, 앱의 테마를 따르고, `apps.storage`에 저장하고, `onBack`으로 화면을 쌓는 페이지. mock은 개발할 때만               |
| `AGENTS.md`                          | SDK의 `AGENTS.md`. 첫 줄이 스킬을 가리키고, 끝에 "This project" 절이 붙는다                                                |
| `.claude/skills/chatic-app/SKILL.md` | SDK 스킬의 사본. Claude Code는 여기서 찾고, 다른 도구는 `AGENTS.md`를 거쳐 닿는다                                          |
| `MINIAPP.md`                         | 스킬의 계획 파일. 이름이 채워져 있고 1단계가 다음이다                                                                      |
| `.gitignore`                         | `node_modules` · `dist` · `.env` · `*.local` · `*.zip`                                                                     |

시스템 언어가 한국어면(또는 `--lang ko`) 한국어로 말하고 `AGENTS.ko.md`와 `SKILL.ko.md`를 복사합니다.

- **새 폴더나 빈 폴더에만** 만듭니다. 파일이 있는 폴더에는 아무것도 쓰지 않고 그렇다고 말합니다. 스킬이 이미 쓴
  `MINIAPP.md`는 세지 않고 그대로 두며, `.git`과 시스템의 `.DS_Store`도 세지 않습니다.
- **Node.js 20.19 이상**이 필요합니다(Vite가 요구). 더 오래된 것이면 아무것도 쓰기 전에 그렇다고 말합니다.
- **`--no-install`**은 파일만 쓰고 멈춥니다. 스킬이 이것을 쓰고, 설치는 물어본 뒤에 합니다.
- **`--name`**은 질문 없이 이름을 줍니다. 폴더를 주지 않으면 지금 폴더입니다.
- **아는 사람용**, 묻지 않는 것: `--template react`(그냥 TypeScript 대신 React), `--permissions share,userKey`,
  `--display clean|titled|immersive`, `--orientation any|portrait|landscape`.
- **서버 · 계정 · 배포를 만들지 않고** git 저장소도 만들지 않으며, 네트워크는 `npm install`에만 씁니다.

시작 파일은 `templates/`에 있고, `init`이 이름 · 버전 · 메타태그를 채웁니다. 매니페스트는 쓰지 않습니다. SDK의 파일은 이 패키지 옆에 설치된 SDK에서
가져오므로 `init`에는 둘 다 필요하고, `npx`가 둘을 같이 받아 옵니다. 0.2.0에서 생겼고, 스킬이 `init`을 부르는 첫 릴리스인 SDK 0.3.1 이상이 필요합니다.

## 페이지의 메타태그

앱은 페이지의 이름 · 설명 · 아이콘 · 권한 · 화면 모드 · 방향을 빌드한 `index.html`의 태그에서 읽습니다. 파일에 적힌
태그만 셉니다. 앱은 파일을 읽기만 하고 아무것도 돌리지 않으므로, 스크립트가 넣은 태그는 보지 못합니다. `init`이 전부
적습니다:

```html
<title>Quiz night</title>
<meta name="application-name" content="Quiz night" />
<meta name="description" content="이 미니앱이 하는 일을 한 줄로 적어 주세요." />
<link rel="icon" type="image/png" sizes="180x180" href="./icon.png" />
<link rel="apple-touch-icon" sizes="180x180" href="./icon.png" />
<meta name="chatic:permissions" content="" />
<meta name="chatic:display" content="clean" />
<meta name="chatic:orientation" content="portrait" />
```

| 태그                                 | 담는 것                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------- |
| `application-name`, 없으면 `<title>` | 사람에게 보일 이름, 1~100자                                               |
| `description`                        | 페이지가 하는 일 한 줄                                                    |
| `apple-touch-icon`, 없으면 `icon`    | 아이콘. `index.html` 기준 상대 경로                                       |
| `chatic:permissions`                 | 권한을 쉼표로 나눠(`share,openUrl`). 요청할 권한이 없으면 비운다          |
| `chatic:display`                     | `clean`(앱의 기본값), `titled`, `immersive`                               |
| `chatic:orientation`                 | `any`(앱의 기본값), `portrait`, `landscape`. `init`은 `portrait`를 적는다 |

템플릿은 `base: './'`로 빌드하므로, 아이콘 · 스크립트 · 스타일 경로가 페이지를 어디서 내보내든(하위 폴더도) 맞게
풀립니다.

태그 이전에 만든 페이지는 `.well-known/chatic-app.json`, 곧 매니페스트로 자신을 밝힙니다. 앱은 페이지에 앱의
태그(`application-name`이나 `chatic:` 태그)가 하나도 없을 때만 매니페스트를 읽습니다. `verify`는 그런 페이지에 경고하고
통과시킵니다. 태그와 매니페스트가 같이 있으면 매니페스트를 앱이 읽지 않는다고 경고합니다.

## `verify`

프로젝트의 스크립트에 넣고, 빌드한 뒤 돌립니다.

```json
{ "scripts": { "verify": "chatic-apps verify" } }
```

```bash
npm run build
npm run verify
```

스크립트 없이 부를 때는 패키지의 전체 이름으로 부릅니다: `npx @lemoncloud/chatic-apps-devtools verify`. 그냥
`npx chatic-apps`로 부르지 마세요. 이 패키지가 설치되지 않은 곳에서는 npm이 그 이름을 가진 다른 패키지를 받아 오며,
그것은 이 패키지가 아닙니다.

```text
Chatic 앱 검사

✓ 이름 · 아이콘 · 화면(메타태그)
✗ 권한
  • "share" 권한이 필요한 기능을 쓰는데 요청하지 않았습니다 (src/app.ts:212) → index.html의 chatic:permissions에 "share" 권한을 넣으세요
✓ 코드
✓ 번들
✓ 시작
✓ 뒤로가기와 닫기
…

화면 이동 검사는 건너뛰었습니다: 화면마다 뒤로가기와 정리를 검사하려면 chatic-apps.scenarios.ts를 두세요.
번들: 파일 4개, 23.0 KB.

✗ 고칠 것 1개.
```

- **고칠 것은 한 줄에 하나**: 무엇이 문제인가 → 어떻게 고치나, 그리고 파일과 줄 또는 화면. 고칠 것이 없는 묶음은 ✓ 한 줄로
  접힙니다.
- **경고**(`!`)는 고치면 좋지만 넘기는 것을 막지 않습니다: 매니페스트만 있는 페이지, 태그 옆에 남은 매니페스트.
- **영어 또는 한국어**로 시스템 언어(`LC_ALL`, `LC_MESSAGES`, `LANG`)를 따릅니다. `--lang en`이나 `--lang ko`로
  고릅니다.
- **`--details`**는 줄마다 그 뒤의 규칙이나 시나리오 이름을 덧붙이고, **`--json`**은 전부를 데이터로 출력합니다.
- **빌드 폴더는 `dist/`**입니다. 다른 폴더면 `--dist`로, 프로젝트 폴더는 `--root`로 알려 줍니다.
- **설정이 필요 없습니다.** 시나리오 파일이 없으면 화면 정보가 필요 없는 동작 검사(시작, 첫 화면 뒤로가기, 닫기, 테마,
  숨김과 복귀, 동의 거절, 클라우드 변경, 한도 초과, `immersive` 페이지라면 휴대폰 돌리기)만 돌리고, 시나리오 파일을 두면 화면 검사가 더해진다고 알려 줍니다.
  아직 빌드하지 않았으면 먼저 빌드하라고 알려 줍니다.
- 고칠 것이 없으면 경고가 있어도 `0`, 있으면 `1`로 끝납니다.

이 패키지는 `@lemoncloud/chatic-apps-devtools`(명령 `chatic-apps`)로 배포되며, 배포 설정은
`package.publish.json`입니다. `@lemoncloud/chatic-apps-sdk` 0.3.1 이상이 함께 있어야 합니다. 배포(0.1.0, 0.2.0)는
출처 증명이 붙는 CI 배포가 아니라 손으로 했습니다. 이 명령은 작성자의 컴퓨터에서 돌기 때문에 공격자에게 값진
표적이라, 배포를 CI로 옮기는 일은 아직 남아 있습니다.

## `bundle`

`chatic-apps bundle`은 빌드 폴더를 넘길 zip으로 묶습니다: 폴더의 내용을 압축 파일 맨 위에(`index.html`,
아이콘, `assets/…`, 페이지에 아직 있으면 매니페스트) 넣고, 그 밖의 것은 넣지 않습니다. 꼭 있어야 하는 것은 `index.html` 하나입니다. `verify`처럼 프로젝트의 `bundle`
스크립트로 둡니다. `--out`으로 다른 파일을 지정하지 않으면 `<프로젝트 폴더>.zip`을 쓰고, 빌드되지 않았거나 링크가 있는
폴더와 빌드 폴더 안을 가리키는 `--out`은 거절하며(다음 번들이 앞선 zip까지 묶게 된다), 같은 빌드는 같은 바이트로 묶습니다 — 항목을 정렬하고 날짜를 1980-01-01로 둡니다. 다른 것은
점검하지 않으므로 `verify`를 먼저 돌리세요.

## 안쪽: `check`와 `scenarios`

`verify`는 점검기 다음에 시나리오 실행기를 돌립니다. 둘 다 따로 쓰는 명령으로도 남아 있습니다. CI용이고, 규칙 이름이
붙은 날것의 출력이 필요한 사람을 위한 것입니다.

```bash
npx nx build @chatic/chatic-apps-devtools          # into dist/libs/chatic-apps-devtools
node dist/libs/chatic-apps-devtools/cli.js verify    --root <page> [--dist <built folder>]
node dist/libs/chatic-apps-devtools/cli.js check     --root <page> --dist <built folder>
node dist/libs/chatic-apps-devtools/cli.js scenarios --root <page> --dist <built folder> [--mock <module>]
```

셋 다 실패하면 `1`, 통과하면 `0`으로 끝나고, `--json`을 붙이면 데이터로 출력합니다. 결과의 `ok`는 `error`인 발견이
없을 때 참입니다. 발견마다 `severity`가 있고, `warning`은 통과합니다. `verify`가 출력하는 쉬운 말
메시지는 `src/i18n/`(`en.ts`, `ko.ts`)에 있고, 모든 규칙과 모든 시나리오 문제를 키로 갖습니다. 메시지 없이 더한 규칙은
컴파일되지 않습니다.

이 도구들은 이 저장소 밖에 둔 기준 미니앱으로 검증됩니다. 작성자의 프로젝트와 같은 모양입니다: 이 패키지와 SDK를
패키지로 설치하고, `verify`를 통과하며, 그 시험이 일부러 미니앱을 깨뜨려 — 점검 규칙마다 하나씩, 그리고 페이지가 흔히
틀리는 시나리오마다 — 검사마다 제 경우를 잡는지 보입니다. 이 저장소에는 페이지가 하나도 없습니다.

### `check`

빌드한 `index.html`의 메타태그(태그가 없을 때만 매니페스트), 소스(`src/`와 `index.html`), 빌드한 번들(기본은 `dist/`)을
읽습니다. 페이지를 돌리지는 않습니다. 빌드하지 않았으면 `bundle/missing`을 내고 태그를 읽지 않습니다. 소스
`index.html`은 앱이 받는 파일이 아니기 때문입니다.

| 규칙                          | 지키는 것                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `meta/missing`                | 빌드한 `index.html`에 앱의 태그가 있거나, 매니페스트가 있다                      |
| `meta/name`                   | `application-name`이나 `<title>`이 1~100자다                                     |
| `meta/description`            | `description`이 있고 비어 있지 않다                                              |
| `meta/icon`                   | `apple-touch-icon`이나 `icon`을 걸었고, 건 파일이 빌드 결과에 있다               |
| `meta/permissions`            | `chatic:permissions`가 있다. 요청할 권한이 없으면 비어 있다                      |
| `meta/unknown-permission`     | `chatic:permissions`의 이름을 모두 앱이 안다                                     |
| `meta/display`                | `chatic:display`가 `clean`, `titled`, `immersive` 중 하나다                      |
| `meta/orientation`            | `chatic:orientation`이 `any`, `portrait`, `landscape` 중 하나다                  |
| `meta/script-only`            | 앱이 읽는 태그를 `index.html`에 적지 않고 코드가 만들지 않는다                   |
| `meta/unused-permission`      | `chatic:permissions`의 권한은 모두 소스 어딘가에서 쓴다                          |
| `meta/missing-permission`     | 권한이 필요한 호출은 모두 그 권한이 `chatic:permissions`에 있다                  |
| `meta/manifest-only`          | 경고: 페이지에 태그가 없고 매니페스트만 있다                                     |
| `meta/manifest-ignored`       | 경고: 페이지에 태그와 매니페스트가 같이 있다. 앱은 매니페스트를 읽지 않는다      |
| `manifest/invalid`            | 매니페스트를 읽을 때, JSON 객체이고 `permissions`는 배열이다                     |
| `manifest/version`            | `manifestVersion`이 `1`이다                                                      |
| `manifest/name`               | `name`이 1~100자다                                                               |
| `manifest/unknown-field`      | 모든 항목을 앱이 읽는다                                                          |
| `manifest/unknown-permission` | 모든 권한을 앱이 안다                                                            |
| `manifest/display`            | `display`가 `clean`, `titled`, `immersive` 중 하나다                             |
| `manifest/orientation`        | `orientation`이 `any`, `portrait`, `landscape` 중 하나다                         |
| `manifest/unused-permission`  | 요청한 권한은 모두 소스 어딘가에서 쓴다                                          |
| `manifest/missing-permission` | 권한이 필요한 호출은 모두 그 권한을 요청했다                                     |
| `code/unknown-data-method`    | 따옴표 안의 클라우드 데이터 메서드 이름은 SDK가 타입을 갖고 있는 것이다          |
| `code/local-storage`          | `localStorage`를 쓰지 않는다                                                     |
| `code/os-theme`               | 코드와 CSS 모두에서 `prefers-color-scheme`를 쓰지 않는다                         |
| `code/history-routing`        | `pushState`/`replaceState`, 해시 경로, `popstate`, 브라우저 · 해시 라우터가 없다 |
| `code/popup`                  | `window.open`이나 `window.opener`를 쓰지 않는다                                  |
| `code/version-compare`        | `appVersion`/`protocolVersion`을 비교하지 않는다                                 |
| `code/error-message`          | 오류의 `message`로 분기하지 않는다                                               |
| `bundle/missing`              | 번들 폴더가 있다                                                                 |
| `bundle/layout`               | 맨 위에 빌드된 `index.html`이 있다                                               |
| `bundle/build-output-only`    | 소스, 소스 맵, 패키지 파일, 숨김 파일이 없다                                     |
| `bundle/mock`                 | SDK의 mock이 프로덕션 번들에 없다                                                |

코드 규칙은 주석을 비운 소스를 읽으므로, 금지된 것을 이름으로 언급한 주석에는 걸리지 않습니다. 파서가 아니라 패턴이라서
특이하게 쓴 위반은 놓칠 수 있고, 금지된 이름을 언급만 한 문자열에 걸릴 수 있습니다. `manifest/…` 규칙은 매니페스트에서
읽은 페이지에만 돕니다. `meta/script-only`는 앱의 태그 이름을 따옴표 안에 쓰면서 태그를 만들거나 바꾸는
코드(`createElement('meta')`, `setAttribute`, `head.append`, `innerHTML`, JSX `<meta>`)를 찾습니다.

**쓰는 권한**은 권한이 필요한 호출(`copy`, `share`, `openUrl`, `getUserKey`, `data.sendMessage`, `data.react`, `data.session`,
플레이스 프로필 도우미)을 SDK나 그 타입을 가져오는 파일에서만 찾고, 따옴표 안의 데이터 메서드 이름에서도 찾습니다.
메서드마다의 권한은 SDK의 `DataCalls`와 `DataStreams` 타입을 키로 하는 표에서 나옵니다. SDK가 메서드를 더하거나
빼면 여기서 컴파일이 깨집니다.

**네트워크 대상**은 나열만 하고 실패로 치지 않습니다: 소스의 `fetch`, `WebSocket`, `EventSource`,
`XMLHttpRequest.open`, `sendBeacon`, `axios`, 원격 `import()`, 그리고 번들 스크립트에 적힌 모든 호스트(외부
라이브러리의 호출은 여기서 드러납니다). 앱은 페이지가 클라우드에서 읽은 값을 거르지 않으므로, 페이지가 무엇을 어디로
보내는지는 작성자가 살필 몫입니다.

**번들 크기**는 파일 종류별로 출력합니다. 작성자와 릴리스 기록을 위한 것입니다.

### `scenarios`

빌드한 페이지를 SDK의 앱 mock 위에 열고, 사용자와 앱이 페이지에 하는 일을 걸어 봅니다. 브라우저 없이 돕니다:
창은 [jsdom](https://github.com/jsdom/jsdom)이, 페이지의 ES 모듈 스크립트를 클래식 스크립트 하나로 바꾸는 일은
esbuild가 합니다(jsdom은 모듈을 돌리지 못합니다). 그래서 설치는 패키지 둘이고 브라우저 내려받기가 없습니다. 대신
아무것도 배치하거나 그리지 않으므로 레이아웃, 안전 영역, 실제 터치는 여기서 시험하지 않습니다. 실행기는 앱이나 서버에
닿지 않습니다.

| 시나리오          | 실패하는 경우                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`           | 페이지가 오류를 던지거나, 연결하지 않거나, 데이터 권한이 있는데 `apps.data.connect()`를 부르지 않거나, 첫 화면에서 뒤로가기를 쥘 때            |
| `screens`         | 화면이 Android 뒤로가기를 쥐지 않거나, 뒤로가기가 첫 화면으로 돌아오지 않거나, 뒤로간 뒤 스트림 · 오래 사는 객체의 리스너 · interval이 남을 때 |
| `back-at-root`    | 첫 화면에서 Android 뒤로가기가 페이지를 닫지 않을 때                                                                                           |
| `close-guard`     | 3초 안의 두 번째 닫기가 닫지 않을 때                                                                                                           |
| `theme`           | 앱의 테마가 바뀌어도 페이지가 바뀌지 않을 때                                                                                                   |
| `hide-resume`     | 저장소를 쓰는 페이지가 숨겨질 때 저장하지 않거나, 다시 보일 때 깨질 때                                                                         |
| `actions`         | 동작이 오류를 던지거나 보고할 때                                                                                                               |
| `device-refused`  | 카메라와 마이크가 막힌 상태에서 동작이 오류를 던지거나 보고할 때                                                                               |
| `consent-refused` | 사용자가 클라우드 데이터를 거절하면 페이지가 오류를 던지거나 다시 물을 때                                                                      |
| `cloud-change`    | 스트림이 열린 채 남거나, 스트림이 열려 있던 페이지가 반응하지 않거나, 계속 데이터를 요청할 때                                                  |
| `big-list`        | 5,000행 목록에서 화면이 요소를 2,000개 넘게 그릴 때                                                                                            |
| `rate-limited`    | `RATE_LIMITED`로 거절된 읽기를 다시 시도하지 않을 때                                                                                           |
| `rotation`        | 휴대폰을 돌렸다 되돌릴 때(inset이 바뀔 때) `immersive` 페이지가 오류를 던지거나 보고할 때. `immersive` 페이지에서만 돈다                       |

오류는 페이지가 던진 것(동기로, 이벤트 리스너에서, 처리하지 않은 rejection으로)과 `reportError`로 보고한 것입니다.
스트림은 오가는 메시지로 셉니다: 구독해서 답을 받은 것에서 구독 해제한 것과 앱이 끝낸 것을 뺍니다. 리스너는 창, 문서,
그 밖에 화면보다 오래 사는 객체에서 셉니다. 요소 자체의 리스너는 요소와 함께 사라지므로 세지 않습니다.

적용되지 않는 시나리오 — 데이터 권한이 없거나, 화면이나 동작을 적지 않은 경우 — 는 돌지 않았다고 알립니다.

#### 시나리오 파일

실행기는 프로젝트 루트의 `chatic-apps.scenarios.ts`(또는 `.mts`, `.js`, `.mjs`)에서 페이지의 화면과 데이터를
배웁니다. 기본 내보내기는 이렇습니다.

```ts
import type { ScenarioConfig } from '@lemoncloud/chatic-apps-devtools';

import { mockData } from './src/mockData';

export default {
    data: mockData, // what the mock answers: the page's own development data
    ready: '[data-action="done"]', // present once the page has started
    screens: [
        { name: 'rooms', open: ['[data-action="rooms"]'] }, // each click opens one screen
        { name: 'members', open: ['[data-action="members"]'], tap: ['[data-action="member"]'] },
    ],
    actions: [{ name: 'share', click: '[data-action="share"]' }],
} satisfies ScenarioConfig;
```

권한과 화면 모드는 빌드한 `index.html`의 태그에서, 태그가 없으면 매니페스트에서 가져옵니다. mock은 프로젝트에 설치된 SDK(`@lemoncloud/chatic-apps-sdk/mock`)에서
가져오고, `--mock`으로 다른 모듈을 지정할 수 있습니다. 이 저장소는 SDK의 워크스페이스 이름인
`@chatic/chatic-apps-sdk/mock`을 씁니다.

## API

`verify`, `formatVerify`, `bundle`이 명령들의 API입니다. `check`, `runScenarios`, `loadDist`, `loadEntry`, `openPage`,
`loadScenarioConfig`는 시험용으로 내보냅니다. `loadEntry`는 페이지를 소스에서 프로덕션 빌드처럼(`import.meta.env.DEV`가
false) 묶고, 소스를 바꾸는 함수를 받을 수 있습니다. 페이지의 시험이 일부러 깨뜨린 사본을 만드는 방법입니다.
`openPage`는 페이지를 열기 전에 호스트 — mock이든 실제 호스트든 — 를 끼워 넣는 고리를 받습니다. `openMockedPage`는 SDK의 mock을 미리 설치한 채로 페이지를 열고 — mock의 옵션으로 시험이 고른 컨텍스트,
`display: 'immersive'`, 또는 오래된 앱처럼 `display`와 `safeArea`가 없는 상태를 줄 수 있습니다 — mock의 컨트롤러를
`app`으로 돌려줍니다.

빌드는 이 API의 선언 파일 하나, `index.d.ts`를 `index.js`, `cli.js` 옆에 씁니다.

## 시험

여기의 시험은 페이지가 필요 없는 부분을 봅니다: 코드 규칙이 읽는 주석 지우기, SDK 메서드와 맞춘 권한 표, 두 언어의
모든 메시지, 언어 고르기, 시나리오 파일 없이 도는 시나리오, 출력 모양, 빈 폴더에서의 `verify`, 그리고 이 README와
한국어판(`README.ko.md`)의 짝 — 같은 제목과 코드 블록, 서로를 가리키는 첫 줄 — 을 SDK의 짝 검사로 봅니다. 점검기의
메타태그 규칙은 작은 빌드 페이지로 시험합니다: 태그가 다 있을 때, 하나씩 빠지거나 틀렸을 때, 스크립트가 만든 태그,
매니페스트만 있을 때, 태그 옆의 매니페스트. `init`은 임시 폴더에서 시험합니다: 쓰는 파일, 메타태그와 그 기본값, 매니페스트가 없는 것, 두 패키지 `package.publish.json`과 맞춘 버전, 스킬 사본과
`AGENTS.md` 첫 줄, 질문 하나, 파일이 있는 폴더에는 아무것도 쓰지 않는 것, 그리고 템플릿마다 빌드한 뒤 `verify`를
통과하는 것, 태그를 빼면 실패하는 것. 다른 검사는 이 저장소 밖의 기준 미니앱에서 시험합니다.

시험 실행기(jest, `node --test`)는 페이지의 처리하지 않은 rejection을 스스로 가로채 시험을 실패시키므로, 그 경우는
실행기 아래에서는 보이지 않습니다. 명령은 그냥 Node에서 돌 때 이를 문제로 알립니다.

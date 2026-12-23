# 창달판 — 공용 배포용 PWA 패키지

배달 라이더를 위한 개인 성과 기록·분석·목표 앱 **창달판**의 공용 배포 세트입니다.
개인 기록·목표·시트 ID 같은 개인 데이터는 0건이며, 모든 기록은 쓰는 사람의 폰(브라우저 `localStorage`)에만 저장됩니다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 소개·미리보기·설치 안내 랜딩 페이지 (배포 주소의 첫 화면) |
| `app.html` | 실제 창달판 PWA 앱 본체 (`manifest.webmanifest`의 `start_url` → 홈 화면 아이콘을 누르면 바로 열림) |
| `manifest.webmanifest` | PWA 이름(`창달판`)·테마(`#132A3E`)·아이콘·`start_url: "./app.html"` |
| `sw.js` | Service Worker. 정적 자산을 `changdalpan-v{버전}` 캐시에 저장. **자동 `skipWaiting` 없음** — 사용자가 [업데이트]를 누를 때만 `SKIP_WAITING` 메시지로 전환 |
| `version.json` | 현재 배포 버전·날짜·변경 메모. 앱이 열릴 때와 [업데이트 확인] 시 `./version.json?t=...`로 확인 |
| `icon.svg` | 딥 마린(`#132A3E`) 배경 달력+스쿠터 아이콘 |
| `apps-script.gs` | (선택) 본인 구글 스프레드시트와 실시간 양방향 연동용 범용 Apps Script |

## GitHub Pages 배포

1. GitHub에 새 저장소를 만든다 (무료 GitHub Pages는 Public 저장소).
2. 이 폴더(`public-delivery-log/`)의 파일들을 저장소 루트에 올린다.
3. 저장소 **Settings → Pages → Build and deployment**에서 `Deploy from a branch`, 브랜치 `main` / `/ (root)` 선택 후 저장.
4. 잠시 뒤 `https://<아이디>.github.io/<저장소>/` 로 랜딩 페이지가 열린다.
   - 랜딩의 **창달판 시작하기 →** 버튼이 `./app.html`로 이동한다.
   - 크롬 Android에서 `⋮ → 홈 화면에 추가(또는 앱 설치)`로 설치하면 홈 화면 아이콘이 `app.html`을 바로 연다.

> 로컬에서 `file://`로 열어도 앱은 동작하지만, Service Worker·업데이트 확인은 https(또는 localhost)에서만 동작합니다. 코드는 `file://`에서 조용히 건너뛰도록 되어 있습니다.

## 새 버전 올리기 (선택적 업데이트)

앱은 새 버전이 있어도 저절로 바뀌지 않습니다. 아래 3곳의 버전을 함께 올려 배포하면:

1. `version.json`의 `version` (예: `"1.0.1"`), `releasedAt`, `notes`
2. `sw.js`의 `const VERSION = "1.0.1"`
3. `app.html`의 `const APP_VERSION = "1.0.1"`

사용자가 앱을 열면 `version.json`을 확인해 현재 버전보다 새 버전일 때 화면 위에
`새 버전 v1.0.1가 있어요 · [업데이트] [나중에]` 배너를 띄웁니다.
- **[업데이트]** → 대기 중인 새 Service Worker에 `SKIP_WAITING`을 보내 새 캐시로 전환 후 새로고침. `localStorage` 데이터는 유지.
- **[나중에]** → 그 버전은 `sessionStorage`에 기억해 이번 세션 동안 배너를 다시 띄우지 않음.

## 구글 스프레드시트 연동 (각자 선택)

1. 본인 구글 스프레드시트를 연다 (빈 시트여도 됨).
2. `확장 프로그램 → Apps Script`에 `apps-script.gs` 전체를 붙여 넣고 저장.
3. `배포 → 새 배포 → 웹앱` (실행 계정: 나, 액세스 권한: 모든 사용자 또는 링크가 있는 모든 사용자) → 웹앱 URL(`…/exec`) 복사.
4. 앱 `설정 → 구글 스프레드시트 실시간 연동`에 주소를 넣고 **연동 저장**. 비워 두면 폰 저장 전용.

`성과기록`·`운행기록` 시트가 없으면 처음 호출될 때 머리글과 함께 자동 생성됩니다.

# 여백 (PC, 안드로이드)

`www` 하나를 고쳐 `main`에 올리면 GitHub이 윈도우 설치 파일과 APK를 만들고, 설치된 앱이 새 버전을 알려 줍니다.

## 처음 한 번 할 일

### 1. GitHub 저장소

**공개(Public)** 저장소를 만듭니다. 앱이 로그인 없이 새 버전을 받아야 하기 때문입니다. 올라가는 것은 앱 코드뿐이고 글은 들어가지 않습니다. 아직 파일은 올리지 마세요(3번까지 마친 뒤).

### 2. 안드로이드 서명 열쇠

JDK가 설치된 PC의 이 폴더에서 실행합니다.

    node tools/make-key.mjs

`signing` 폴더가 생깁니다. 이 폴더는 Git에 올라가지 않게 되어 있습니다. **USB나 비밀번호 관리자에 꼭 백업하세요.** 잃어버리면 앱을 지우고 다시 깔아야 업데이트할 수 있습니다.

### 3. 구글 클라우드

https://console.cloud.google.com 에서 **프로젝트 하나**에 모두 만듭니다. 프로젝트가 다르면 PC와 폰이 서로의 글을 못 봅니다. 메뉴 이름은 조금 다를 수 있습니다.

1. API 및 서비스 > 라이브러리에서 **Google Drive API**를 켭니다.
2. Google 인증 플랫폼(OAuth 동의 화면)에서 앱 이름과 이메일을 넣고 대상을 **외부**로 고릅니다.
3. 데이터 액세스에 `https://www.googleapis.com/auth/drive.file`을 추가합니다.
4. 대상에서 **앱 게시**를 누릅니다. 테스트 상태로 두면 PC 로그인이 7일마다 풀립니다.
5. 클라이언트 만들기 > **데스크톱 앱**: 클라이언트 ID와 보안 비밀번호를 적어 둡니다.
6. 클라이언트 만들기 > **Android**: 패키지 이름 `app.yeobaek.writer`, SHA-1은 `signing/SHA-1.txt`의 값.

### 4. GitHub Secrets

저장소의 Settings > Secrets and variables > Actions > New repository secret에서 네 개를 넣습니다. 채팅이나 코드에는 적지 마세요.

| 이름 | 값 |
| --- | --- |
| `GOOGLE_DESKTOP_ID` | 데스크톱 클라이언트 ID |
| `GOOGLE_DESKTOP_SECRET` | 데스크톱 클라이언트 보안 비밀번호 |
| `ANDROID_KEYSTORE_B64` | `signing/ANDROID_KEYSTORE_B64.txt` 내용 전체 |
| `ANDROID_KEY_PASSWORD` | `signing/ANDROID_KEY_PASSWORD.txt` 내용 |

### 5. 올리고 설치하기

    git init -b main
    git add .
    git commit -m "여백"
    git remote add origin https://github.com/내아이디/저장소.git
    git push -u origin main

Actions 탭에서 빌드가 끝나면 Releases에 파일이 생깁니다.

- **PC**: `yeobaek-setup-….exe`. 유료 인증서로 서명하지 않아 SmartScreen 경고가 뜹니다. 추가 정보 > 실행을 누르세요.
- **안드로이드**: 폰에서 Releases를 열어 `yeobaek-….apk`를 받습니다. 처음에는 브라우저에 앱 설치를 허용해야 합니다.

## 업데이트 배포

`www`를 고치고 `git push`하면 됩니다. 버전 번호는 자동으로 오릅니다.

- PC: 알아서 내려받고, 앱을 끄거나 [다시 시작해 설치]를 누를 때 바뀝니다.
- 안드로이드: 앱에 알림이 뜨면 [받기]를 누르고 내려받은 APK를 설치합니다. 글과 로그인은 그대로 남습니다.

## AI가 바로 넣고 고치게 하기

첫 화면의 받은함을 만들면 드라이브의 `여백` 폴더에 문서가 생깁니다.

- `작품 제목 원고`: AI가 읽고, 있는 글을 바로 고치는 문서입니다. 바뀐 줄만 앱에 반영됩니다. 긴 작품은 5만 자쯤마다 `원고 1`, `원고 2`로 나뉩니다. `#` 제목 줄은 바꾸지 않습니다.
- 위쪽의 [저장됨]을 누르면 받은함과 원고 문서를 바로 확인합니다.
- `여백 받은함`: 새 글, 새 작품, 글 순서 변경을 적는 곳입니다. 형식은 문서 맨 위에 있습니다.
- 순서를 바꾸려면 받은함에 다음처럼 작품 이름과 순서 명령만 넣습니다. 기준 글 바로 뒤에 목록 순서대로 옮기며, 다른 글과 본문, 메모는 그대로 유지됩니다. 기준 글 대신 `맨 앞`이라고 쓰면 맨 앞으로 옮깁니다. 제목이 없거나 중복되어 글을 구분할 수 없으면 변경하지 않고 받은함을 남겨 둡니다.

    # 작품: 작품 제목
    ## 순서: 010. 기준 글
    011. 첫 번째 글
    012. 두 번째 글

앱이 켜져 있으면 1분 안에, 꺼져 있으면 다음에 켤 때 자동으로 반영됩니다. 고치기 전 글은 그 글의 ⋯ > 이전 글 보기에서 되돌릴 수 있습니다. 받은함 화면에서 자동 넣기를 끌 수 있습니다.

작품 화면의 [붙여넣어 가져오기]나 안드로이드의 [공유] > 여백으로도 넣을 수 있습니다.

## 내 PC에서 실행해 보기

    npm ci && node tools/prepare.mjs
    cd desktop && npm ci && npm start

로그인까지 시험하려면 `desktop/google.json`에 `{"id":"…","secret":"…"}`를 넣습니다. 이 파일도 Git에 올라가지 않습니다.

## 폴더

- `www` 화면과 동기화(PC와 안드로이드 공통)
- `desktop` PC 껍데기(Electron)
- `android-app` 안드로이드 껍데기(Capacitor)
- `tools` 빌드 준비와 서명 열쇠 만들기

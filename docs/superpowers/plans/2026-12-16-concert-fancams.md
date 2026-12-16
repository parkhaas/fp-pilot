# 콘서트 셋리스트 + 직캠 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Discography 에 콘서트 투어별 셋리스트와 곡마다 직캠 버튼을 보여 준다.

**Architecture:** 나무위키 콘서트 문서(사용자가 저장한 HTML → `source/docs/*.md`)의 `## 일정`·`## 세트리스트` 표를 `lib/concerts.js` 가 읽고, `videos.json` 직캠을 날짜·곡으로 붙여 카드 HTML 을 만든다. `build.js` 는 콘서트 문서마다 세트리스트 소절을 이 카드로 바꾸고, 모든 투어를 모은 「콘서트」 페이지를 하나 더 만든다. 프론트는 기존 문서 렌더링을 그대로 쓰고 CSS 만 추가한다.

**Tech Stack:** Node (CommonJS), cheerio·marked(기존), `node:test` (내장, 새 의존성 없음). 프론트는 손으로 짠 CSS.

**Spec:** `docs/superpowers/specs/2026-12-16-concert-fancams-design.md`

## Global Constraints

- 나무위키 자동 요청 우회 금지. 콘서트 HTML 은 사용자가 `tools/discography/.cache/html/` 에 저장한 파일을 쓴다 (현재 이름: `LOVE FROM_.htm`, `FROM NOW_.htm`, `NOW TOMORROW_.htm`, `TOMORROW GLOW_.htm`).
- Tailwind 금지. `assets/css/style.css` 토큰(`--brand`, `--brand-weak`, `--surface-2`, `--border`, `--radius-lg` …)만 쓰고, 라이트·다크(`html.dark`) 모두 확인.
- 셋리스트는 나무위키 표에 있는 것만. 표 없는 회차는 "셋리스트 미등록".
- 대상 직캠 category: `fancam_fromis91`, `fancam_fan`, `stage_fancam`. 날짜가 일정 회차와 같아야 붙는다.
- 커밋·푸시는 사용자가 요청할 때만 (아래 Commit 단계는 사용자 요청 시에만 실행). `build.js` 뒤에는 `git checkout tools/discography/source/covers.md`.

## Review Focus

- 제목 날짜가 `261122`·`2026.11.22`·`[4K]261122` 처럼 섞여 있음 → 모두 같은 회차로 (Task 2 테스트).
- 곡명 표기 차이: `'BLUE_HEART'`·`#TWISTED_LOVE`·`럽디제`(별명) → 앞의 둘은 맞고, 별명은 「기타 직캠」으로 (Task 2).
- 한 날짜 칸만 다른 앙코르 (`LOVE BOMB` 이 9/5·9/6 만) → 그날 표시 (Task 1).
- 셋리스트 표 없는 회차(홍콩 11.22)와 일정 행의 `〃` (Task 1, 3).
- 여러 멤버가 나오는 직캠 → "단체" 버튼, 같은 곡·같은 멤버 직캠 여러 개 → 채널명으로 구분 (Task 2, 3).

---

### Task 1: 일정·세트리스트 파서

**Files:**
- Create: `tools/discography/lib/concerts.js`
- Create: `tools/discography/test/concerts.test.js` (픽스처는 테스트 안 문자열로, TOMORROW GLOW 문서 일부를 줄여서)
- Modify: `tools/discography/package.json` — `"test": "node --test test/"`

**Interfaces:**
- Produces: `parseSchedule(md: string) -> Array<{date: "YYYY-MM-DD", country, city, venue}>` — 표의 `**2026년**` 같은 연도 행으로 연도를 이어 붙이고, `〃` 는 윗줄 값.
- Produces: `parseSetlists(md: string, schedule) -> Array<{leg: string /* "서울 콘서트" 또는 "" */, dates: string[], items: Array<{type: "song"|"vcr"|"talk", part: string /* "Sec.1"/"ENCORE"/"1" */, title, album, only: string[] /* 이 곡을 한 날짜, 비면 전부 */}>}>` — `### 소제목`이 없으면 leg "" 하나. 헤더 행 `**9월 4일**<br>1회차` 에서 월·일을 읽어 schedule 의 연도로 날짜를 만든다. 둘째 열이 비고 다른 열에만 값이 있으면 그 열 날짜만 `only`.
- Produces: `splitSong(cell: string) -> {title, album}` — `곡명[각주]<br>[앨범](url)`.

- [ ] **Step 1: 테스트** — `parseSchedule` 이 TOMORROW GLOW 일정에서 `2026-09-04`~`2026-11-22` 8회차, 9월 5일 행 city/venue 가 9월 4일 값과 같음, 11.22 country "홍콩". `parseSetlists` 가 legs `["서울 콘서트","대만 콘서트",…]`, 서울 첫 곡 `{type:"song", title:"Rewind", album:"from our Memento Box"}`, `LOVE BOMB` 의 `only` = `["2026-09-05","2026-09-06"]`, `FUN!` only `["2026-09-06"]`, VCR `Another Me` 는 type "vcr", `너를 따라, 너에게[3]` 의 title 은 `너를 따라, 너에게`. FROM NOW 픽스처(소제목 없음) → leg "" 하나, dates 2개.
- [ ] **Step 2:** `cd tools/discography && npm test` → FAIL (모듈 없음)
- [ ] **Step 3:** 구현. 표 행 분해는 `|` 로 나누되 링크 안 `|` 없음(확인됨).
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5 (요청 시):** Commit

### Task 2: 직캠 매칭

**Files:**
- Modify: `tools/discography/lib/video-fancams.js` — `parseDate` 를 `module.exports` 에 추가 (동작 그대로)
- Modify: `tools/discography/lib/concerts.js`
- Modify: `tools/discography/test/concerts.test.js`

**Interfaces:**
- Consumes: `parseDate(title) -> "YYYY-MM-DD"|""` (video-fancams.js)
- Produces: `matchFancams(videos, memberName: {id: name}, schedule, setlists) -> Map<date, {bySong: Map<normTitle, Cam[]>, other: Cam[]}>`, `Cam = {label /* 멤버 이름 또는 "단체" */, member, channel, title, href}`.
- Produces: `normSong(s) -> string` — 소문자, `_`→공백, 기호·공백 제거 (`BLUE_HEART` = `Blue Heart`, `Love=Disaster` = `lovedisaster`).
- 곡 추출 순서: 따옴표 안 → `#해시태그` (첫 번째, `#4K`·`#직캠` 제외) → 없으면 other. 날짜의 셋리스트에 없는 곡이어도 다른 날짜엔 있을 수 있으므로, 그 회차 셋리스트(또는 셋리스트 없는 회차면 추출된 곡명 그대로) 기준으로 넣는다: 셋리스트 없는 회차는 `bySong` 키를 추출 곡명으로 둔다.

- [ ] **Step 1: 테스트** — 가짜 videos 6개: `"261122 프로미스나인 홍콩콘서트 'Day 1' 우주대스타 박지원 CAM"`(members ["jiwon"]) → 2026-11-22 bySong "day1" 에 label "박지원"; `"[4K]260905 프로미스나인 - 'Cold Blood' 직캠 Fancam"`(members 3명) → 2026-09-05 "coldblood" label "단체"; `"260904 … #TWISTED_LOVE 하영 CAM"` → 서울 셋리스트에 Twisted Love 없음 → 2026-09-04 의 other; `"260906 … ♡Love=Disaster♡ 럽디제 박지원 CAM"` → 따옴표 없음·해시 없음 → other; 날짜 `260801`(일정 없음) → 어디에도 없음; category `shorts` → 제외.
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5 (요청 시):** Commit

### Task 3: 카드 HTML + 빌드 연결

**Files:**
- Modify: `tools/discography/lib/concerts.js` — `concertCards`
- Modify: `tools/discography/docs.json` — 4개 추가: `{"title":"LOVE FROM.","kind":"concert","label":"콘서트","layout":"cards","nolist":true,"saved":"LOVE FROM_.htm"}` 등. 그리고 집계 페이지는 docs.json 이 아니라 build.js 가 만든다.
- Modify: `tools/discography/fetch.js` — docs 루프에서 `d.saved` 가 있으면 네트워크 대신 `.cache/html/<saved>` 를 읽어 변환. 파일이 없으면 "브라우저로 <url> 을 열어 .cache/html/<saved> 로 저장하세요" 출력. 네트워크 403 이면 같은 안내.
- Modify: `tools/discography/build.js` — (a) `d.kind === "concert"` 문서의 `## 세트리스트` 소절을 `concertCards` 결과로 교체, `## 단체 사진`·`## 슬로건 문구` 같은 나머지는 그대로; (b) 모든 concert 문서를 최신 투어 먼저 모아 `data/discography/docs/콘서트.json` (slug "콘서트", title "콘서트", kind "guide", label "셋리스트 · 직캠", layout "cards", 투어마다 section 하나, 제목 = 투어 이름 + 기간)과 index docs 항목; (c) `LINKS.docs[norm("프로미스나인/공연 및 행사")] = "콘서트"` 로 그룹 문서의 "자세한 내용은 … 공연 및 행사" 링크가 집계 페이지로 가게.
- Modify: `tools/discography/check.js` — 투어·회차·곡·붙은 직캠·기타 직캠 수 출력, 셋리스트 0곡 투어가 있으면 문제로 보고.
- Modify: `tools/discography/README.md` — 콘서트 문서 저장 방법, 나무위키 403 안내.
- Modify: `tools/discography/test/concerts.test.js`

**Interfaces:**
- Consumes: Task 1·2 함수들.
- Produces: `concertCards(schedule, setlists, cams) -> string` — 회차 묶음(leg)마다 `<article class="dg-concert">`: `<header>` 에 날짜 범위 `<time>`, 도시·장소; `<ol class="dg-setlist">` 각 곡 `<li><b>곡</b><small>앨범</small>[<em class="dg-only">9/5·9/6</em>]<span class="dg-stage-links">직캠 버튼…</span></li>`, VCR·TALK 는 `<li class="is-break">`; 셋리스트 없는 leg 는 `<p class="dg-stage-note">셋리스트 미등록</p>` + 곡별 직캠 목록; 끝에 `기타 직캠` 줄. 직캠 버튼은 음악 방송과 같은 `<a class="dg-stage-btn is-cam dg-yt" …>` (같은 label 이 여럿이면 `label · channel`). 전체를 `<div class="dg-concerts">` 로 감싼다. 셋리스트 없는 회차 중 일정에만 있는 날짜는 나라·도시 이름으로 leg 를 만든다(예: "홍콩").

- [ ] **Step 1: 테스트** — `concertCards` 결과에 `dg-concerts`, "Rewind", `dg-only` 안 "9/5", "셋리스트 미등록"(홍콩), 직캠 href `https://www.youtube.com/watch?v=` 포함, 단체 버튼 텍스트 "단체".
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** concertCards 구현 후 docs.json·fetch.js·build.js·check.js·README 수정.
- [ ] **Step 4:** `npm test` → PASS. 그다음 `node fetch.js --md-only` (콘서트 4개 md 생성), `node build.js`, `node check.js` → 투어 4, 홍콩 직캠 붙음(11.22 직캠 24개 중 대부분), 문제 없음. `git checkout tools/discography/source/covers.md`.
- [ ] **Step 5 (요청 시):** Commit

### Task 4: 화면 스타일 + 확인

**Files:**
- Modify: `assets/css/style.css` — `.dg-stages` 근처에 `.dg-concerts`(그리드 `minmax(min(100%, 340px), 1fr)`), `.dg-concert`(= `.dg-stage` 테두리·라운드·hover), `.dg-setlist`(번호, 곡/앨범 위계), `.is-break`(흐린 작은 글씨), `.dg-only`(작은 배지).
- Modify: `assets/js/discography.js:175` — `wide` 정규식에 `dg-concerts` 추가.
- Modify: `assets/css/fx-max.css` (선택) — `.dg-concert` 진입 애니메이션을 `.dg-stage` 와 같이.

- [ ] **Step 1:** 임시 `.claude/launch.json` (`python -m http.server 8123`) 로 띄우고 서비스워커 해제, `?view=discography` → 그룹 문서 "공연 및 행사" 링크 → 콘서트 페이지, TOMORROW GLOW. 문서.
- [ ] **Step 2:** 라이트·다크, 모바일(375) 폭 스크린샷 확인: 카드 겹침 없음, 버튼 줄바꿈 자연스러움, 콘솔 오류 없음.
- [ ] **Step 3:** 임시 launch.json 삭제. `git status` 로 변경 목록 확인 후 사용자에게 보고 (커밋은 요청 시).

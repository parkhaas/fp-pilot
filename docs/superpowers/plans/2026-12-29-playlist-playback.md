# 목록 연속 재생 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 현재 조회 목록을 팝업에서 순서대로 연속 재생(옆 재생 목록·이전/다음·전체화면 유지)하고, 같은 목록을 YouTube 임시 재생목록으로 열 수 있게 한다.

**Architecture:** 순수 로직(큐 이동, YouTube URL 생성)은 새 파일 `assets/js/playlist.js`에 두고 node:test로 검증한다. `app.js`의 단일 iframe 모달을 YouTube IFrame Player API 기반으로 바꿔 플레이어를 한 번만 만들고 `loadVideoById`로 영상을 교체한다(전체화면 유지). 모달은 PC 2단(영상|목록), 모바일 1단(영상 위, 목록 아래).

**Tech Stack:** 바닐라 JS(빌드 없음), 손으로 짠 CSS 토큰(`assets/css/style.css`, Tailwind 금지), YouTube IFrame API(`https://www.youtube.com/iframe_api`, host `https://www.youtube-nocookie.com`), Node 내장 `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-29-playlist-playback-design.md`

## Global Constraints
- 커밋·푸시하지 않는다 (사용자 정책: 요청 시에만). 각 Task의 "Commit" 단계는 생략.
- CSS는 기존 토큰(`--surface`, `--border`, `--brand-strong`, `--text-3`, `--radius-lg`, `--shadow-lg` …)만 사용, 라이트/다크(`html.dark`) 모두 확인.
- YouTube 임시 재생목록은 앞 **50개**까지: `https://www.youtube.com/watch_videos?video_ids=<id1>,<id2>,...`
- 마지막 영상 종료 후 정지 (반복·셔플 없음).
- 새 JS 파일은 `service-worker.js`의 `SHELL`에 추가하고 `VERSION`을 올린다.

## Review Focus
- 목록 1개짜리: 이전/다음 비활성, 종료 시 정지 — Task 1 테스트.
- 연속 임베드 불가(오류 101/150)로 끝까지 건너뛰다 목록이 끝나면 정지(무한 루프 없음) — Task 1 `next()` 끝에서 `null` 테스트 + Task 2 브라우저 확인.
- 팝업을 닫은 뒤 다시 열 때 이전 영상 소리가 남지 않음 — Task 2 확인 단계.
- IFrame API 로드 실패(차단·오프라인) 시 기존 단일 iframe으로 재생 — Task 2 폴백.
- 50개 초과 목록의 "YouTube에서 열기"는 앞 50개만, 시작 영상 기준 — Task 1 테스트.

---

### Task 1: 큐·URL 순수 로직

**Files:**
- Create: `assets/js/playlist.js`
- Test: `tools/playlist/playlist.test.js`

**Interfaces:**
- Produces (`window.FFPlaylist`, Node에선 `module.exports`):
  - `createQueue(items: Video[], start = 0) -> Queue`
  - `Queue`: `index: number`, `length: number`, `current() -> Video|null`, `next() -> Video|null`(끝이면 `null`, index 그대로), `prev() -> Video|null`(처음이면 `null`), `goTo(i) -> Video|null`(범위 밖 `null`), `hasNext() -> bool`, `hasPrev() -> bool`
  - `ytPlaylistUrl(items: Video[], start = 0) -> string` — `items.slice(start, start+50)`의 `videoId`를 콤마로 이은 watch_videos URL

- [ ] **Step 1: 실패하는 테스트 작성** — `tools/playlist/playlist.test.js` (`require("../../assets/js/playlist")`)
  - `createQueue([a,b,c], 1).current() === b`; `next() === c`; `next() === null` 이고 `index === 2`
  - `createQueue([a]).hasNext() === false && hasPrev() === false`; `prev() === null`
  - `goTo(5) === null`, `goTo(0) === a` 후 `index === 0`
  - `ytPlaylistUrl` 60개(id `v0..v59`), start 5 → `"https://www.youtube.com/watch_videos?video_ids=v5,...,v54"` (50개)
- [ ] **Step 2: 실행해 실패 확인** — `node --test tools/playlist/` → FAIL (모듈 없음)
- [ ] **Step 3: 구현** — 파일 끝에서 `if (typeof module !== "undefined") module.exports = api; else window.FFPlaylist = api;`
- [ ] **Step 4: 통과 확인** — `node --test tools/playlist/` → PASS

### Task 2: IFrame API 플레이어 + 큐 연동 (app.js)

**Files:**
- Modify: `assets/js/app.js` — 모달 섹션(`openModal`/`closeModal`, ~1453-1485), `card()`(~979-1016), `renderGrid()`(~896-968)
- Modify: `index.html:148-153` (playlist.js를 app.js 앞에 로드), `service-worker.js:6-19`

**Interfaces:**
- Consumes: Task 1 `FFPlaylist.createQueue`, `ytPlaylistUrl`
- Produces: `playList(list: Video[], start: number)` — 모달을 열고 `start`부터 재생. `renderGrid()`는 `state.playList = list`를 저장하고, `card(v, idx)`의 클릭은 `playList(state.playList, idx)`.
  `showCurrent()` — 제목/부가정보/배지/YouTube 링크/목록 강조 갱신. `renderQueue()` — Task 3 마크업에 목록 행 그리기.

- [ ] **Step 1: `loadYtApi() -> Promise<YT|null>`** — 최초 호출 때 `iframe_api` 스크립트 1회 주입, `window.onYouTubeIframeAPIReady`로 resolve, 8초 타임아웃·onerror면 `null`.
- [ ] **Step 2: 플레이어 1회 생성** — `new YT.Player(<#modalPlayer 안 div>, { host: "https://www.youtube-nocookie.com", videoId, playerVars: { autoplay: 1, rel: 0, playsinline: 1 }, events: { onStateChange, onError } })`. 이후 영상 교체는 `player.loadVideoById(id)`만 (iframe 재생성 금지 → 전체화면 유지).
  - `onStateChange`: `YT.PlayerState.ENDED`면 `queue.next()` 있으면 재생, 없으면 정지.
  - `onError`(코드 2/5/100/101/150): 동일하게 다음으로 건너뜀.
  - API `null`이면 기존 단일 iframe HTML로 폴백(자동 다음 없음, 이전/다음 버튼은 iframe src 교체로 동작).
- [ ] **Step 3: `closeModal()`** — `player.stopVideo()` 후 `player.destroy()`, `player = null`, `#modalPlayer` 비움 (재오픈 시 새로 생성).
- [ ] **Step 4: 브라우저 확인** — `serve.bat`로 띄우고: 카드 클릭 → 해당 영상 재생; 영상 끝 근처로 탐색 → 다음 영상 자동 재생; YouTube 전체화면에서 끝나도 전체화면 유지; 닫았다 다시 열어 소리 겹침 없음; 콘솔 오류 없음.
- [ ] **Step 5: `node --test tools/playlist/` 재실행** → PASS

### Task 3: 2단 모달 레이아웃 · 재생 목록 UI

**Files:**
- Modify: `index.html:108-123` (모달 마크업), `assets/css/style.css` 모달 섹션(~686-760)과 반응형(~1679-1686)

**Interfaces:**
- Consumes: Task 2 `renderQueue()`, `showCurrent()`, `queue`
- Produces: 마크업 id — `#modalQueue`(목록 `<ol>`), `#modalPrev`, `#modalNext`, `#modalPos`("3 / 120"), `#modalYtList`(YouTube에서 열기 링크)

- [ ] **Step 1: 마크업** — `.modal-panel` 안을 `.modal-main`(player+info+이전/다음 컨트롤)과 `aside.modal-side`(헤더: "재생 목록" + `#modalPos` + `#modalYtList`, 본문: `ol#modalQueue.nice-scroll`)로 분리. 행 = 썸네일 + 제목 2줄 말줄임 + 채널, 현재 행 `aria-current="true"` + 강조.
- [ ] **Step 2: CSS** — PC(≥900px): `.modal-panel { width: min(1280px, 100%); display: grid; grid-template-columns: minmax(0,1fr) 340px; }`, `.modal-side` 높이는 패널 높이에 맞추고 목록만 스크롤. 900px 미만: 1단, 목록 `max-height: 40dvh`. 버튼 hover transition, 현재 행 좌측 포인트 바(`--brand-strong`). 목록이 1개면 `.modal-side` 숨김.
- [ ] **Step 3: 동작** — 행 클릭 → `queue.goTo(i)` 재생; 현재 행이 목록 안에서 보이도록 `scrollIntoView({ block: "nearest" })`; 이전/다음 버튼 `disabled` 반영. 목록 행은 최대 수천 개 가능 → 썸네일 `loading="lazy"`.
- [ ] **Step 4: 브라우저 확인** — PC/모바일(375px) 폭, 라이트/다크 스크린샷. motion.js의 `bindFlip(".modal-panel")` 애니메이션이 깨지지 않는지.

### Task 4: "전체 재생" · "YouTube에서 열기" 버튼

**Files:**
- Modify: `assets/js/app.js` `renderGrid()` 헤더(~914-930), `assets/css/style.css` 그리드 헤더(~407-430)

**Interfaces:**
- Consumes: Task 2 `playList`, Task 1 `ytPlaylistUrl`

- [ ] **Step 1: 헤더 버튼** — `grid-count` 뒤에 `<button class="head-btn primary" id="playAllBtn">`(lucide `play`, "전체 재생")와 `<a class="head-btn" id="ytListBtn" target="_blank" rel="noopener noreferrer">`(lucide `list-video`, "YouTube에서 열기", `title`과 작은 보조문구 "앞 50개"). 목록 0개면 둘 다 렌더하지 않음.
- [ ] **Step 2: 동작** — `playAllBtn` → `playList(state.playList, 0)`. `ytListBtn.href = ytPlaylistUrl(list, 0)`. 모달 `#modalYtList.href = ytPlaylistUrl(queue items, queue.index)`.
- [ ] **Step 3: 브라우저 확인** — 전체 재생이 첫 카드부터 시작; 정렬 변경 후 순서 반영; YouTube 링크가 50개 id를 담고 새 탭으로 열림. 모바일 폭에서 헤더 줄바꿈 정상.

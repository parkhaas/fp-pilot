const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseSchedule, parseSetlists, splitSong } = require("../lib/concerts");

const fx = (n) => fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8").replace(/\r\n/g, "\n");
const TG = fx("tomorrow-glow.md");
const FN = fx("from-now.md");

test("parseSchedule: 연도 행과 〃 를 이어 붙인다", () => {
  const s = parseSchedule(TG);
  assert.equal(s.length, 7);
  assert.equal(s[0].date, "2026-09-04");
  assert.equal(s[6].date, "2026-11-22");
  assert.equal(s[1].city, s[0].city);
  assert.equal(s[1].venue, s[0].venue);
  assert.equal(s[0].country, "대한민국");
  assert.equal(s[6].country, "홍콩");
});

test("parseSchedule: 연도 없는 표는 year 인자를 쓴다", () => {
  const s = parseSchedule(FN, 2024);
  assert.deepEqual(s.map((x) => x.date), ["2024-01-27", "2024-01-28"]);
  assert.equal(s[1].venue, s[0].venue);
});

test("splitSong: 곡명·각주·앨범", () => {
  assert.deepEqual(splitSong("Rewind<br>[from our Memento Box](https://namu.wiki/w/x)"), { title: "Rewind", album: "from our Memento Box" });
  assert.deepEqual(splitSong("너를 따라, 너에게[3]<br>[To. Day](https://namu.wiki/w/y)"), { title: "너를 따라, 너에게", album: "To. Day" });
  assert.deepEqual(splitSong("FUN! (JP Ver.)"), { title: "FUN! (JP Ver.)", album: "" });
});

test("parseSetlists: 도시 소제목별, 날짜별 칸", () => {
  const sched = parseSchedule(TG);
  const legs = parseSetlists(TG, sched);
  assert.deepEqual(legs.map((l) => l.leg), ["서울 콘서트", "대만 콘서트", "일본 콘서트"]);
  const seoul = legs[0];
  assert.deepEqual(seoul.dates, ["2026-09-04", "2026-09-05", "2026-09-06"]);
  const songs = seoul.items.filter((i) => i.type === "song");
  assert.deepEqual(songs[0], { type: "song", part: "Sec.1", title: "Rewind", album: "from our Memento Box", only: [] });
  assert.deepEqual(seoul.items[0], { type: "vcr", part: "VCR", title: "Another Me", album: "", only: [] });
  const bombs = songs.filter((i) => i.title === "LOVE BOMB").map((i) => i.only);
  assert.deepEqual(bombs, [["2026-09-05"], ["2026-09-06"]]);
  assert.deepEqual(songs.find((i) => i.title === "FUN!").only, ["2026-09-06"]);
  assert.ok(songs.some((i) => i.title === "너를 따라, 너에게"));
  // "**Encore**[2]" 처럼 굵은 글씨뿐인 칸은 곡이 아니다
  assert.ok(!songs.some((i) => /encore/i.test(i.title)));
});

test("parseSetlists: 소제목 없는 문서는 leg 하나", () => {
  const legs = parseSetlists(FN, parseSchedule(FN, 2024));
  assert.equal(legs.length, 1);
  assert.equal(legs[0].leg, "");
  assert.deepEqual(legs[0].dates, ["2024-01-27", "2024-01-28"]);
  assert.ok(legs[0].items.filter((i) => i.type === "song").length > 10);
});

test("parseSchedule: 장소만 바뀐 회차는 남기고, 취소된 회차만 뺀다", () => {
  const md = [
    "## 일정", "",
    "| **날짜** | **국가** | **도시** | **장소** |",
    "| --- | --- | --- | --- |",
    "| **2025년** |  |  |  |",
    "| 08.26 | [미국](https://x) | [뉴욕](https://x) | ~~Kings Theatre~~[취소]<br> Palladium Times Square |",
    "| 09.02 | 〃 | [피닉스](https://x) | ~~Mullett Arena~~[취소] |",
    "",
  ].join("\n");
  const s = parseSchedule(md);
  assert.deepEqual(s.map((x) => x.date), ["2025-08-26"]);
  assert.equal(s[0].venue, "Palladium Times Square");
});

test("parseSetlists: 일정에 없는 날짜 칸이 끼어도 칸 위치가 맞고, 굵은 글씨 칸은 곡이 아니다", () => {
  const sched = [{ date: "2025-08-28" }, { date: "2025-08-30" }];
  const md = [
    "## 세트리스트", "",
    "| **No** | **8월 26일** | **8월 28일** | **8월 30일** |",
    "| --- | --- | --- | --- |",
    "| Sec.1 | WE GO<br>[9 WAY TICKET](https://x) |  |  |",
    "| Sec.1 |  |  | DM<br>[Midnight Guest](https://x) |",
    "| Fan<br>Event |  |  | [**SPECIAL VCR**](https://x)[5] |",
    "",
  ].join("\n");
  const [leg] = parseSetlists(md, sched);
  assert.deepEqual(leg.dates, ["2025-08-28", "2025-08-30"]);
  assert.deepEqual(leg.items.map((i) => [i.type, i.title, i.only]), [["song", "WE GO", []], ["song", "DM", ["2025-08-30"]]]);
});

const { matchFancams, normSong } = require("../lib/concerts");

test("normSong: 대소문자·_·기호·공백 무시", () => {
  assert.equal(normSong("BLUE_HEART"), normSong("Blue Heart"));
  assert.equal(normSong("Love=Disaster"), "lovedisaster");
  assert.equal(normSong("You Are My Everything"), normSong("YouAreMyEverything"));
});

test("matchFancams: 날짜·곡으로 붙이고, 못 맞추면 기타", () => {
  const TGs = parseSchedule(TG);
  const legs = parseSetlists(TG, TGs);
  const names = { all: "전원", jiwon: "박지원", hayoung: "송하영" };
  const v = (id, title, members, category = "fancam_fromis91", channelTitle = "프로미스9.1") => ({ videoId: id, title, members, category, channelTitle });
  const videos = [
    v("a1", "261122 프로미스나인 홍콩콘서트 'Day 1' 우주대스타 박지원 CAM", ["jiwon"]),
    v("a2", "[4K]260905 프로미스나인 - 'Cold Blood' 직캠 Fancam", ["all"], "fancam_fan", "shingshingbomi"),
    v("a3", "260904 프로미스나인 서울콘서트 #TWISTED_LOVE 하영 CAM", ["hayoung"]),
    v("a4", "260906 프로미스나인 ♡Love=Disaster♡ 럽디제 박지원 CAM", ["jiwon"]),
    v("a5", "260801 프로미스나인 'Day 1' CAM", ["jiwon"]),
    v("a6", "260905 'Cold Blood' 쇼츠", ["all"], "shorts"),
    v("a7", "[4K]260906 프로미스나인 'LOVE BOMB + Stay This Way' 직캠", ["all"], "fancam_fan", "shingshingbomi"),
  ];
  const m = matchFancams(videos, names, TGs, legs);
  // 셋리스트 없는 회차(홍콩): 제목의 곡명으로
  const hk = m.get("2026-11-22");
  assert.deepEqual([...hk.songs.values()].map((s) => [s.name, s.cams.map((c) => c.label)]), [["Day 1", ["박지원"]]]);
  // 셋리스트 있는 회차: 셋리스트 곡 키로, 여러 명은 "단체"
  const d5 = m.get("2026-09-05");
  assert.equal(d5.songs.get(normSong("Cold Blood")).cams[0].label, "단체");
  assert.equal(d5.songs.get(normSong("Cold Blood")).cams[0].href, "https://www.youtube.com/watch?v=a2");
  // 그날 셋리스트에 없는 곡 → 기타
  assert.deepEqual(m.get("2026-09-04").other.map((c) => c.href.slice(-2)), ["a3"]);
  // 따옴표 없는 "♡Love=Disaster♡" 도 그날 셋리스트 곡명을 단어로 찾아 붙는다
  assert.equal(m.get("2026-09-06").songs.get(normSong("Love=Disaster")).cams[0].href.slice(-2), "a4");
  // "A + B" 는 두 곡 모두에
  const d6 = m.get("2026-09-06");
  assert.ok(d6.songs.get(normSong("LOVE BOMB")).cams.length === 1);
  assert.ok(d6.songs.get(normSong("Stay This Way")).cams.length === 1);
  // 일정에 없는 날짜, shorts 는 어디에도 없다
  assert.ok(!m.has("2026-08-01"));
  const all = [...m.values()].flatMap((x) => [...x.songs.values()].flatMap((s) => s.cams).concat(x.other));
  assert.ok(!all.some((c) => c.href.endsWith("a5") || c.href.endsWith("a6")));
});

test("matchFancams: 솔로 무대 곡명 앞의 '이름:' 은 떼고 비교", () => {
  const sched = [{ date: "2025-10-24" }];
  const legs = [{ leg: "", dates: ["2025-10-24"], items: [{ type: "song", part: "Solo", title: "이채영: You Are My Everything", album: "", only: [] }] }];
  const m = matchFancams([{ videoId: "s1", title: "[4K]251024 이채영 ChaeYoung 'YouAreMyEverything' 직캠Fancam", members: ["chaeyoung"], category: "fancam_fan", channelTitle: "x" }], { chaeyoung: "이채영" }, sched, legs);
  assert.equal(m.get("2025-10-24").songs.get(normSong("You Are My Everything")).cams[0].label, "이채영");
});

test("matchFancams: 따옴표 없는 제목은 그날 셋리스트 곡명을 단어 단위로 찾는다", () => {
  const TGs = parseSchedule(TG);
  const legs = parseSetlists(TG, TGs);
  const v = (id, title) => ({ videoId: id, title, members: ["jiwon"], category: "fancam_fromis91", channelTitle: "프로미스9.1" });
  const m = matchFancams([
    v("b1", "260906 프로미스나인 막콘 [ Wonderland ]"),
    v("b2", "260905 프로미스나인 중콘 [ 지원 CAM, We go & DM ]"),
    v("b3", "260906 fromis_9 막콘 인사"),
  ], { jiwon: "박지원" }, TGs, legs);
  assert.equal(m.get("2026-09-06").songs.get(normSong("Wonderland")).cams.length, 1);
  const d5 = m.get("2026-09-05");
  assert.ok(d5.songs.has(normSong("WE GO")) && d5.songs.has(normSong("DM")));
  // "fromis" 안의 "from" 은 곡 from 이 아니다
  assert.ok(!m.get("2026-09-06").songs.has(normSong("from")));
  assert.equal(m.get("2026-09-06").other.length, 1);
});

const { concertCards } = require("../lib/concerts");

test("concertCards: 셋리스트·날짜 배지·직캠 버튼·미등록 회차", () => {
  const schedule = parseSchedule(TG);
  const setlists = parseSetlists(TG, schedule);
  const v = (id, title, members, channelTitle = "프로미스9.1") => ({ videoId: id, title, members, category: "fancam_fan", channelTitle });
  const cams = matchFancams([
    v("c1", "260905 프로미스나인 - 'Rewind' 직캠", ["all"]),
    v("c2", "261122 프로미스나인 홍콩콘서트 'Day 1' 박지원 CAM", ["jiwon"]),
    v("c3", "260906 프로미스나인 멘트 직캠", ["all"]),
  ], { jiwon: "박지원" }, schedule, setlists);
  const html = concertCards(schedule, setlists, cams);
  assert.match(html, /^<div class="dg-concerts">/);
  assert.match(html, /Rewind/);
  assert.match(html, /<em class="dg-only">9\.5<\/em>/); // LOVE BOMB 은 9/5 만
  assert.match(html, /셋리스트 미등록/); // 일본(곡 없음)·홍콩(표 없음)
  assert.match(html, /홍콩/);
  assert.match(html, /href="https:\/\/www\.youtube\.com\/watch\?v=c1"/);
  assert.match(html, />9\.5 단체</); // 회차가 여럿인 묶음은 버튼에 날짜
  assert.match(html, /기타 직캠/);
  assert.match(html, /멘트 직캠/); // 기타 직캠은 제목(날짜·그룹명 뺀) 으로
  assert.doesNotMatch(html, /<script/);
});

test("matchFancams: 셋리스트 없는 회차는 같은 투어 곡명으로 맞춘다", () => {
  const TGs = parseSchedule(TG);
  const legs = parseSetlists(TG, TGs);
  const v = (id, title) => ({ videoId: id, title, members: ["jiwon"], category: "fancam_fromis91", channelTitle: "프로미스9.1" });
  const m = matchFancams([
    v("h1", "261122 프로미스나인 홍콩콘서트 'BLUE_HEART' 박지원 CAM"),
    v("h2", "261122 프로미스나인 홍콩콘서트 ♡Love=Disaster♡ 럽디제 박지원 CAM"),
    v("h3", "261122 프로미스나인 홍콩콘서트 'New Song' CAM"),
  ], { jiwon: "박지원" }, TGs, legs);
  const hk = m.get("2026-11-22");
  assert.equal(hk.songs.get(normSong("Blue Heart")).name, "Blue Heart");
  assert.equal(hk.songs.get(normSong("Love=Disaster")).name, "Love=Disaster");
  // 투어에 없는 곡은 지어내지 않고 기타로
  assert.ok(!hk.songs.has(normSong("New Song")));
  assert.equal(hk.other.length, 1);
  // 카드에서는 최근 회차 셋리스트 순서 (대만: Blue Heart → Love=Disaster)
  const html = concertCards(TGs, legs, m);
  const hkHtml = html.slice(html.indexOf("<h4>홍콩</h4>"));
  assert.ok(hkHtml.indexOf("Blue Heart") < hkHtml.indexOf("Love=Disaster"));
});

test("concertCards: 겹치는 버튼은 채널이 다를 때만 채널 이름, 같으면 번호", () => {
  const sched = [{ date: "2026-11-22", country: "홍콩", city: "", venue: "" }];
  const v = (id, ch) => ({ videoId: id, title: "261122 'Blue Heart' CAM", members: ["jiwon"], category: "fancam_fromis91", channelTitle: ch });
  const legs = [{ leg: "홍콩", dates: ["2026-11-22"], items: [{ type: "song", part: "1", title: "Blue Heart", album: "", only: [] }] }];
  const html1 = concertCards(sched, legs, matchFancams([v("x1", "A"), v("x2", "A")], { jiwon: "박지원" }, sched, legs));
  assert.match(html1, />박지원 1</);
  assert.match(html1, />박지원 2</);
  const html2 = concertCards(sched, legs, matchFancams([v("y1", "A"), v("y2", "B")], { jiwon: "박지원" }, sched, legs));
  assert.match(html2, />박지원 · A</);
  assert.match(html2, />박지원 · B</);
});

test("검토 1: 날짜가 정해진 줄은 그 날짜 직캠만, 같은 곡 줄이 겹치면 한 번만, 이름 붙은 줄은 그 멤버만", () => {
  const sched = [{ date: "2025-08-08" }, { date: "2025-08-10" }];
  const legs = [{ leg: "서울", dates: ["2025-08-08", "2025-08-10"], items: [
    { type: "song", part: "E", title: "from", album: "", only: ["2025-08-08"] },
    { type: "song", part: "E", title: "from", album: "", only: ["2025-08-10"] },
    { type: "song", part: "E", title: "from", album: "", only: ["2025-08-10"] },
    { type: "song", part: "S", title: "이채영 : 짧은 치마", album: "", only: ["2025-08-10"] },
    { type: "song", part: "S", title: "송하영 & 박지원 : 짧은 치마", album: "", only: ["2025-08-10"] },
  ] }];
  const v = (id, title, members) => ({ videoId: id, title, members, category: "fancam_fan", channelTitle: "c" });
  const names = { chaeyoung: "이채영", hayoung: "송하영" };
  const cams = matchFancams([v("f8", "250808 'from' 직캠", ["all"]), v("s1", "250810 이채영 '짧은 치마' 직캠", ["chaeyoung"]), v("s2", "250810 송하영 '짧은 치마' 직캠", ["hayoung"])], names, sched, legs);
  const html = concertCards(sched, legs, cams);
  const rows = html.split("<li").slice(1);
  const ids = (r) => (r.match(/watch\?v=(\w+)/g) || []).map((x) => x.slice(8));
  assert.deepEqual(ids(rows[0]), ["f8"]);
  assert.deepEqual(ids(rows[1]), []);
  assert.deepEqual(ids(rows[2]), []);
  assert.deepEqual(ids(rows[3]), ["s1"]);
  assert.deepEqual(ids(rows[4]), ["s2"]);
});

test("검토 2·4: 애매한 짧은 곡명은 [ ] 안에서만, 사운드체크·출근길은 기타", () => {
  const TGs = parseSchedule(TG);
  const legs = parseSetlists(TG, TGs);
  const v = (id, title) => ({ videoId: id, title, members: ["jiwon"], category: "fancam_fromis91", channelTitle: "c" });
  const m = matchFancams([
    v("w1", "260904 프로미스나인 콘서트 Day 1 엔딩 인사"),
    v("w2", "260905 프로미스나인 Message from 하영"),
    v("w3", "260905 We go to 고려대 출근길"),
    v("w4", "260906 Teacher's day 이벤트"),
    v("w5", "260905 사운드체크 'Cold Blood'"),
    v("k1", "260906 프로미스나인 막콘 [ from ]"),
    v("k2", "260905 프로미스나인 Supersonic 하영 Cam"),
  ], { jiwon: "박지원" }, TGs, legs);
  const songIds = (d) => [...(m.get(d) || { songs: new Map() }).songs.values()].flatMap((s) => s.cams.map((c) => c.href.slice(-2)));
  assert.deepEqual(songIds("2026-09-04"), []);
  assert.deepEqual(songIds("2026-09-05").sort(), ["k2"]);
  assert.deepEqual(songIds("2026-09-06"), ["k1"]);
});

test("검토 3: 셋리스트 없는 회차는 해시태그 전부를 투어 곡명과 맞추고, 못 맞추면 기타", () => {
  const TGs = parseSchedule(TG);
  const legs = parseSetlists(TG, TGs);
  const v = (id, title) => ({ videoId: id, title, members: ["jiwon"], category: "fancam_fromis91", channelTitle: "c" });
  const m = matchFancams([
    v("j1", "261114 프로미스나인 #도쿄콘서트 #Airplane Mode"),
    v("j2", "261114 프로미스나인 #디엠"),
    v("j3", "261114 프로미스나인 #도쿄콘서트 #메리_고_라운드 #Merry_Go_Round"),
  ], { jiwon: "박지원" }, TGs, legs);
  const d = m.get("2026-11-14");
  assert.deepEqual([...d.songs.values()].map((s) => s.name).sort(), ["Airplane Mode", "Merry Go Round"]);
  assert.deepEqual(d.other.map((c) => c.href.slice(-2)), ["j2"]);
});

test("검토 1 보완: 메들리 직캠은 두 곡 줄 모두에 남는다", () => {
  const sched = [{ date: "2026-09-06" }];
  const legs = [{ leg: "서울", dates: ["2026-09-06"], items: [
    { type: "song", part: "E", title: "LOVE BOMB", album: "", only: [] },
    { type: "song", part: "E", title: "Stay This Way", album: "", only: [] },
  ] }];
  const cams = matchFancams([{ videoId: "md1", title: "260906 'LOVE BOMB + Stay This Way' 직캠", members: ["all"], category: "fancam_fan", channelTitle: "c" }], {}, sched, legs);
  const html = concertCards(sched, legs, cams);
  assert.equal((html.match(/watch\?v=md1/g) || []).length, 2);
});

test("제목이 날짜·그룹·멤버·CAM 을 빼면 곡명뿐이면, 짧은 곡명도 붙인다", () => {
  const sched = [{ date: "2024-01-27" }];
  const legs = [{ leg: "", dates: ["2024-01-27"], items: [{ type: "song", part: "1", title: "DM", album: "", only: [] }] }];
  const v = (id, title) => ({ videoId: id, title, members: ["nagyung"], category: "fancam_fromis91", channelTitle: "c" });
  const m = matchFancams([v("d1", "240127 프로미스나인 DM"), v("d2", "240127 프로미스나인 DM 이나경 Cam"), v("d3", "240127 프로미스나인 DM 이벤트")], { nagyung: "이나경" }, sched, legs);
  const day = m.get("2024-01-27");
  assert.deepEqual(day.songs.get("dm").cams.map((c) => c.href.slice(-2)), ["d1", "d2"]);
  assert.deepEqual(day.other.map((c) => c.href.slice(-2)), ["d3"]);
});

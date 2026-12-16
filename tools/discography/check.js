#!/usr/bin/env node
/* build.js 결과가 사이트에서 쓸 수 있는 상태인지 점검한다. 문제가 있으면 종료 코드 1.
   사용: node check.js */
const fs = require("fs");
const path = require("path");

const OUT = path.resolve(__dirname, "..", "..", "data", "discography");
const problems = [];
const warn = (m) => problems.push(m);

const idx = JSON.parse(fs.readFileSync(path.join(OUT, "index.json"), "utf8"));
const ids = new Set();
let prev = "9999-99-99";

for (const a of idx.albums) {
  if (ids.has(a.id)) warn(`중복 id: ${a.id}`);
  ids.add(a.id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.releaseDate)) warn(`${a.id}: 발매일 형식 이상 (${a.releaseDate})`);
  if (a.releaseDate > prev) warn(`${a.id}: 최신순 정렬이 깨졌습니다`);
  prev = a.releaseDate;
  if (!a.tracks.length) warn(`${a.id}: 수록곡 없음`);
  if (a.status !== "cancelled" && a.trackCount !== a.tracks.length) warn(`${a.id}: 곡 수 불일치 (표기 ${a.trackCount} / 파싱 ${a.tracks.length})`);
  if (a.status !== "cancelled" && !a.titleTracks.length) warn(`${a.id}: 타이틀곡 표시가 없습니다`);
  if (a.status !== "cancelled" && !a.cover) warn(`${a.id}: 커버 없음`);
  if (a.cover && !fs.existsSync(path.join(OUT, a.cover.file))) warn(`${a.id}: 커버 파일 없음 (${a.cover.file})`);
  if (a.hasDetail && !fs.existsSync(path.join(OUT, "albums", a.id + ".json"))) warn(`${a.id}: 상세 JSON 없음`);
  for (const t of a.tracks) if (!Object.keys(t.credits).length && a.status !== "cancelled") warn(`${a.id} ${t.no}. ${t.title}: 크레딧 없음`);
}

// 본문에 나무위키 링크가 남지 않아야 한다 (출처 표기는 JSON 이 아니라 페이지 코드에서 붙인다)
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".json") ? [path.join(d, e.name)] : []));
for (const f of walk(OUT)) {
  const n = (fs.readFileSync(f, "utf8").match(/href=\\?"https:\/\/namu\.wiki\//g) || []).length;
  if (n) warn(`${path.relative(OUT, f)}: 나무위키 링크 ${n}개 남음`);
}
for (const d of idx.docs || []) if (!fs.existsSync(path.join(OUT, "docs", d.slug + ".json"))) warn(`문서 JSON 없음: ${d.slug}`);

// 콘서트 모아보기: 투어마다 회차 카드, 셋리스트 곡, 붙은 직캠·기타 직캠 수
const concertFile = path.join(OUT, "docs", "콘서트.json");
const concertLines = [];
if (fs.existsSync(concertFile)) {
  for (const s of JSON.parse(fs.readFileSync(concertFile, "utf8")).sections) {
    const legs = (s.html.match(/<article class="dg-concert/g) || []).length;
    const songs = (s.html.match(/<li class="is-song/g) || []).length;
    const cams = (s.html.match(/dg-stage-btn is-cam/g) || []).length;
    const other = [...s.html.matchAll(/기타 직캠 (\d+)개/g)].reduce((a, m) => a + +m[1], 0);
    const noList = (s.html.match(/셋리스트 미등록/g) || []).length;
    if (!legs) warn(`콘서트 ${s.title}: 회차 카드 없음`);
    if (!songs && !noList) warn(`콘서트 ${s.title}: 셋리스트 곡이 하나도 없음`);
    concertLines.push(`  ${s.title}: 회차 묶음 ${legs} · 곡 ${songs} · 직캠 ${cams} · 기타 ${other}${noList ? ` · 셋리스트 미등록 ${noList}` : ""}`);
  }
}

console.log(`앨범 ${idx.albums.length}개 점검, 최신 ${idx.albums[0] && idx.albums[0].releaseDate}`);
if (concertLines.length) console.log(`콘서트 ${concertLines.length}개\n${concertLines.join("\n")}`);
if (problems.length) {
  console.log(`\n확인할 것 ${problems.length}건`);
  problems.forEach((p) => console.log(" - " + p));
  process.exit(1);
}
console.log("문제 없음");

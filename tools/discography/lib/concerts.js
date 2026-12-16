/* 나무위키 콘서트 문서(마크다운으로 변환한 것)에서 공연 일정과 세트리스트를 읽고,
   videos.json 의 팬 직캠을 날짜·곡으로 붙여 Discography 의 콘서트 카드로 만든다. */

// 마크다운 표 칸 → 글자만 (이미지·링크 주소·굵은 글씨·취소선 표시·각주 번호 제거)
function cellText(c) {
  return String(c || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)\)?/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\*\*/g, "")
    .replace(/~~/g, "")
    .replace(/\[\d+\]|\[[가-힣]+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// "| a | b |" → ["a","b"]
function cells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

// "## 제목" 소절 본문 (다음 ## 전까지)
function section(md, title) {
  const lines = md.split("\n");
  const i = lines.findIndex((l) => l.trim() === "## " + title || l.trim().startsWith("## " + title + "["));
  if (i < 0) return "";
  let j = i + 1;
  while (j < lines.length && !/^## /.test(lines[j])) j++;
  return lines.slice(i + 1, j).join("\n");
}

const pad = (n) => String(n).padStart(2, "0");

// 일정 표 → [{ date, country, city, venue }]. 연도 행(**2025년**)이 없으면 year 를 쓴다. 취소된 회차(~~장소~~)는 뺀다.
function parseSchedule(md, year) {
  const rows = section(md, "일정").split("\n").filter((l) => l.trim().startsWith("|") && !/^\|\s*-{3}/.test(l.trim()));
  let head = null;
  let y = year ? String(year) : "";
  const out = [];
  let prev = { country: "", city: "", venue: "" };
  for (const line of rows) {
    const cs = cells(line);
    const txt = cs.map(cellText);
    if (!head) {
      if (txt.includes("날짜")) head = { country: txt.indexOf("국가"), city: txt.indexOf("도시"), venue: txt.indexOf("장소") };
      continue;
    }
    const ym = txt[0].match(/^(20\d\d)년$/);
    if (ym) { y = ym[1]; continue; }
    const dm = txt[0].match(/^(\d{1,2})\.\s*(\d{1,2})/);
    if (!dm || !y) continue;
    // 취소선(~~옛 장소~~[취소])은 지우고 읽는다. 지우고 나서 장소가 비면 취소된 회차.
    const raw = cs.map((c) => c.replace(/~~[^~]*~~(\[[^\]]*\])?/g, ""));
    const pick = (k) => {
      const v = head[k] >= 0 ? cellText(raw[head[k]]) : "";
      return v === "〃" || v === "" ? prev[k] : v;
    };
    const cancelled = head.venue >= 0 && /~~/.test(cs[head.venue]) && !cellText(raw[head.venue]);
    const cur = { country: pick("country"), city: pick("city"), venue: cancelled ? "" : pick("venue") };
    prev = cur;
    if (cancelled) continue;
    out.push({ date: `${y}-${pad(dm[1])}-${pad(dm[2])}`, ...cur });
  }
  return out;
}

// "곡명[각주]<br>[앨범](주소)" → { title, album }
function splitSong(cell) {
  const [t, ...rest] = String(cell).split(/<br\s*\/?>/i);
  return { title: cellText(t), album: cellText(rest.join(" ")) };
}

// 칸 하나가 곡이 아닌 구분 표시인지: VCR·TALK 행, 또는 굵은 글씨뿐인 칸("**Encore**[2]")
function breakType(part, cell) {
  if (/^vcr$/i.test(part)) return "vcr";
  if (/^talk$/i.test(part)) return "talk";
  if (/^\s*\*\*[^*]+\*\*(\[\d+\])?\s*$/.test(cell) || /^\s*\[\*\*[^*]+\*\*\]\([^)]*\)(\[\d+\])?\s*$/.test(cell)) return "talk";
  return "song";
}

// 세트리스트 → [{ leg, dates, items: [{ type, part, title, album, only }] }]
// 날짜별 칸 규칙: 그 날짜 칸에 값이 있으면 그 값, 비어 있으면 첫 날짜 칸의 값.
// 행마다 날짜별 곡을 모아, 서로 다른 곡이면 곡마다 항목을 나누고 only 에 그 곡을 한 날짜를 적는다 (모든 날짜면 []).
function parseSetlists(md, schedule) {
  const body = section(md, "세트리스트");
  const byMd = {};
  for (const s of schedule) byMd.hasOwnProperty(s.date.slice(5)) || (byMd[s.date.slice(5)] = s.date);
  const legs = [];
  let leg = "";
  let cur = null;
  for (const line of body.split("\n")) {
    const h = line.match(/^###\s+(.+)/);
    if (h) { leg = cellText(h[1]); cur = null; continue; }
    if (!line.trim().startsWith("|") || /^\|\s*-{3}/.test(line.trim())) continue;
    const cs = cells(line);
    if (cellText(cs[0]) === "No") {
      const dates = cs.slice(1).map((c) => {
        const m = cellText(c).match(/(\d{1,2})월\s*(\d{1,2})일/);
        return m ? byMd[`${pad(m[1])}-${pad(m[2])}`] || "" : "";
      });
      // cols: 칸 위치 그대로의 날짜 (일정에 없는 날짜 칸은 "" — 취소된 회차 등). dates: 실제 날짜만.
      cur = { leg, cols: dates, dates: [...new Set(dates.filter(Boolean))], items: [] };
      legs.push(cur);
      continue;
    }
    if (!cur) continue;
    const part = cellText(cs[0]);
    const cols = cs.slice(1, 1 + cur.cols.length);
    const kind = breakType(part, cols[0] || "");
    if (kind !== "song") {
      if (cellText(cols[0])) cur.items.push({ type: kind === "vcr" ? "vcr" : "talk", part, title: cellText(cols[0]), album: "", only: [] });
      continue;
    }
    const perDate = cur.cols.map((d, j) => ({ d, cell: cols[j] || cols[0] || "" })).filter((x) => x.d);
    const groups = new Map();
    for (const { d, cell } of perDate) {
      if (!cellText(cell) || breakType(part, cell) !== "song") continue;
      const s = splitSong(cell);
      if (!groups.has(s.title)) groups.set(s.title, { ...s, dates: [] });
      groups.get(s.title).dates.push(d);
    }
    const all = [...new Set(cur.dates)];
    for (const g of groups.values()) {
      const ds = [...new Set(g.dates)];
      cur.items.push({ type: "song", part, title: g.title, album: g.album, only: ds.length === all.length ? [] : ds });
    }
  }
  return legs;
}

/* ---------- 직캠 매칭 ---------- */
const { parseDate } = require("./video-fancams");

const CAM_CATS = new Set(["fancam_fromis91", "fancam_fan", "stage_fancam"]);
const normSong = (s) => String(s || "").toLowerCase().replace(/_/g, " ").replace(/[^0-9a-z가-힣ぁ-ゟ゠-ヿ一-鿿]+/g, "");
const stripName = (t) => t.replace(/^[가-힣\s&]+\s*:\s*/, ""); // "이채영: 곡" / "송하영 & 이채영 : 곡" → "곡"
const stripParen = (t) => t.replace(/\s*\([^)]*\)\s*/g, " ").trim(); // "Sky Runner (Korean ver.)" → "Sky Runner"
const spaced = (s) => String(s || "").toLowerCase().replace(/_/g, " ").replace(/[^0-9a-z가-힣ぁ-ゟ゠-ヿ一-鿿]+/g, " ").trim(); // 단어 사이 공백 하나
const HASH_SKIP = /^(4k|직캠|fancam|cam|프로미스나인|fromis_?9|플로버|flover|예능|shorts)$/i;

// 공연 직캠이 아닌 영상 (사운드체크·리허설·출퇴근길·브이로그) → 곡에 붙이지 않고 기타로
const NOT_STAGE = /사운드\s*체[크그]|sound\s*check|리허설|rehearsal|출근|퇴근|브이로그|vlog/i;
// 짧거나 흔한 낱말이라 제목에 우연히 들어가기 쉬운 곡명: 단어 찾기는 [ ] 안에서만
const AMBIGUOUS = new Set(["teacher", "wonderland", "eternal", "rewind", "from", "dm", "0g", "fun", "cheese", "clover"]);
const ambiguous = (name) => normSong(name).length <= 5 || AMBIGUOUS.has(normSong(name));

// 제목 → 곡명 후보. 따옴표 안("A + B" 는 둘로)이 있으면 그것만, 없으면 해시태그 전부
function songsInTitle(t) {
  const q = t.match(/['‘’“"]([^'‘’“”"]{1,}?)['‘’”"]/);
  if (q) return q[1].split(/\s*\+\s*/).map((s) => s.trim()).filter(Boolean);
  return [...t.matchAll(/#([^\s#]+)/g)].map((m) => m[1]).filter((h) => !HASH_SKIP.test(h)).map((h) => h.replace(/_/g, " "));
}

// 날짜 → { songs: Map<곡 키, { name, cams }>, other: Cam[] }. 곡 키는 셋리스트 곡명의 normSong (셋리스트 없는 날은 제목 곡명).
function matchFancams(videos, memberName, schedule, setlists) {
  const known = new Set(schedule.map((s) => s.date));
  // 날짜별 셋리스트 곡: 별칭 키 → 대표 키·이름
  const aliases = new Map();
  const tour = new Map(); // 투어 전체 곡 (셋리스트 없는 회차의 곡명 맞추기용)
  for (const leg of setlists) {
    for (const d of leg.dates) {
      if (!aliases.has(d)) aliases.set(d, new Map());
      const a = aliases.get(d);
      for (const it of leg.items) {
        if (it.type !== "song" || (it.only.length && !it.only.includes(d))) continue;
        const base = stripName(it.title);
        const key = normSong(base);
        for (const k of [key, normSong(stripParen(base))]) {
          if (k && !a.has(k)) a.set(k, { key, name: it.title });
          if (k && !tour.has(k)) tour.set(k, { key, name: it.title });
        }
      }
    }
  }
  // 멤버 이름(성 포함·이름만): 제목에서 지울 때 쓴다
  const names = Object.values(memberName).filter((n) => /^[가-힣]{3}$/.test(n)).flatMap((n) => [n, n.slice(1)]);
  const nameRe = names.length ? new RegExp(names.join("|"), "g") : /$^/;
  const out = new Map();
  const slot = (d) => out.get(d) || out.set(d, { songs: new Map(), other: [] }).get(d);
  for (const v of videos) {
    if (!CAM_CATS.has(v.category)) continue;
    const date = parseDate(v.title);
    if (!known.has(date)) continue;
    const ms = v.members || [];
    const label = ms.length === 1 && ms[0] !== "all" ? memberName[ms[0]] || ms[0] : "단체";
    const cam = { label, member: ms.length === 1 ? ms[0] : "", channel: v.channelTitle || "", title: v.title, href: `https://www.youtube.com/watch?v=${v.videoId}` };
    if (NOT_STAGE.test(v.title)) { slot(date).other.push(cam); continue; }
    const day = aliases.get(date);
    const hasList = day && day.size > 0;
    // 셋리스트 있는 날은 그날 곡만, 없는 날은 투어 전체 곡으로 맞춘다. 투어에 없는 곡명은 지어내지 않는다 (기타로).
    const a = hasList ? day : tour;
    const hits = [];
    const add = (h) => { if (!hits.some((x) => x.key === h.key)) hits.push(h); };
    for (const s of songsInTitle(v.title)) {
      const k = normSong(stripName(s));
      if (!k) continue;
      const hit = a.get(k) || a.get(normSong(stripParen(s)));
      if (hit) add(hit);
    }
    // 따옴표·해시태그로 못 찾았으면, 그날 셋리스트 곡명을 제목에서 단어 단위로 찾는다 ("[ We go & DM ]")
    // 애매한 곡명(DM·from·Day 1 …)은 [ ] 안에서만 찾는다 ("Message from 하영" 은 from 이 아니다)
    if (!hits.length && a.size) {
      const words = ` ${spaced(v.title)} `;
      // 날짜·그룹명·멤버 이름·CAM 을 빼고 남은 글자 (예: "240127 프로미스나인 DM 이나경 Cam" → "dm")
      const bare = ` ${spaced(v.title.replace(/\d{6,8}/g, " ").replace(/프로미스나인|fromis_?9|직캠|fancam|\bcam\b|4k/gi, " ").replace(nameRe, " "))} `;
      const inBrackets = ` ${[...v.title.matchAll(/\[([^\]]*)\]/g)].map((m) => spaced(m[1])).join(" ")} `;
      for (const [, hit] of a) {
        for (const n of [stripName(hit.name), stripParen(stripName(hit.name))]) {
          const w = spaced(n);
          if (!w) continue;
          const where = ambiguous(n) ? inBrackets : words;
          if (where.includes(` ${w} `) || bare === ` ${w} `) add(hit);
        }
      }
    }
    const box = slot(date);
    if (!hits.length) { box.other.push(cam); continue; }
    for (const h of hits) {
      if (!box.songs.has(h.key)) box.songs.set(h.key, { name: h.name, cams: [] });
      box.songs.get(h.key).cams.push(cam);
    }
  }
  return out;
}

/* ---------- 카드 HTML ---------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8, 10)}`; // "2026-09-05" → "9.5"
const range = (ds) => (ds.length > 1 ? `${md(ds[0])} – ${md(ds[ds.length - 1])}` : ds.length ? md(ds[0]) : "");
const year = (ds) => (ds.length ? ds[0].slice(0, 4) : "");

// 직캠 버튼들. 같은 글자의 버튼이 겹치면 채널 이름, 그래도 겹치면 번호를 붙인다.
function camButtons(list) {
  const text = list.map((x) => x.text);
  const count = (arr, t) => arr.filter((y) => y === t).length;
  const channels = (t) => new Set(list.filter((y) => y.text === t).map((y) => y.cam.channel)).size;
  const step1 = list.map((x) => (count(text, x.text) > 1 && x.cam.channel && channels(x.text) > 1 ? `${x.text} · ${x.cam.channel}` : x.text));
  const seen = {};
  return list
    .map((x, i) => {
      let t = step1[i];
      if (count(step1, t) > 1) t = `${t} ${(seen[t] = (seen[t] || 0) + 1)}`;
      return `<a class="dg-stage-btn is-cam dg-yt" href="${esc(x.cam.href)}" target="_blank" rel="noopener noreferrer" title="${esc(x.cam.title)}"><span>${esc(t)}</span></a>`;
    })
    .join("");
}

// 기타 직캠: 제목에서 날짜·[4K]·그룹명을 뺀 글자로 보여 준다
const shortTitle = (t) => t.replace(/^\s*(\[[^\]]*\]\s*)*/, "").replace(/^\d{6}\s*/, "").replace(/프로미스나인|fromis_?9/gi, "").replace(/\s+/g, " ").trim() || t;

// 회차 묶음 하나 → <article>
// order: 셋리스트 없는 회차의 곡 순서 (곡 키 → 가장 최근 셋리스트의 순번)
function legCard(name, dates, sched, items, cams, order) {
  const multi = dates.length > 1;
  const first = sched.find((s) => s.date === dates[0]) || {};
  const place = [first.city, first.venue].filter(Boolean).join(" · ");
  // 곡 줄 하나의 직캠: 그 줄의 날짜(only)만, 이미 앞 줄에 나온 직캠은 빼고, "이채영 : 곡" 처럼 부른 사람이 적힌 줄은 그 사람(또는 단체) 직캠만
  const shown = new Set();
  const camsFor = (it) => {
    const key = normSong(stripName(it.title));
    const who = (it.title.match(/^([가-힣\s&]+?)\s*:/) || [])[1];
    const people = who ? who.split("&").map((s) => s.trim()) : null;
    return (it.only.length ? it.only : dates).flatMap((d) =>
      (((cams.get(d) && cams.get(d).songs.get(key)) || { cams: [] }).cams)
        .filter((c) => !people || c.label === "단체" || people.includes(c.label))
        .filter((c) => !shown.has(key + "|" + c.href) && shown.add(key + "|" + c.href)) // 메들리("A + B")는 두 곡 줄 모두에
        .map((c) => ({ cam: c, text: multi ? `${md(d)} ${c.label}` : c.label }))
    );
  };
  const songs = items.filter((i) => i.type === "song");
  let body;
  let total = 0;
  if (songs.length) {
    body =
      `<ol class="dg-setlist">` +
      items
        .map((it) => {
          if (it.type !== "song") return `<li class="is-break">${esc(it.title)}</li>`;
          const list = camsFor(it);
          total += list.length;
          const only = it.only.length ? `<em class="dg-only">${it.only.map(md).join("·")}</em>` : "";
          const album = it.album ? `<small>${esc(it.album)}</small>` : "";
          return `<li class="is-song${list.length ? " has-cam" : ""}"><div class="dg-setlist-t"><b>${esc(it.title)}</b>${only}${album}</div>${list.length ? `<span class="dg-stage-links">${camButtons(list)}</span>` : ""}</li>`;
        })
        .join("") +
      `</ol>`;
  } else {
    // 셋리스트가 없으면 직캠 제목의 곡 순서대로
    const byName = new Map();
    for (const d of dates) for (const [k, s] of (cams.get(d) || { songs: new Map() }).songs) {
      if (!byName.has(k)) byName.set(k, { name: s.name, list: [] });
      byName.get(k).list.push(...s.cams.map((c) => ({ cam: c, text: multi ? `${md(d)} ${c.label}` : c.label })));
    }
    const rank = (k, i) => (order.has(k) ? order.get(k) : 1e4 + i);
    const sorted = [...byName.entries()].map(([k, s], i) => ({ ...s, r: rank(k, i) })).sort((x, y) => x.r - y.r);
    byName.clear();
    sorted.forEach((s, i) => byName.set(i, s));
    total = [...byName.values()].reduce((a, x) => a + x.list.length, 0);
    body =
      `<p class="dg-stage-note">셋리스트 미등록 — 나무위키에 아직 없어 직캠 제목의 곡으로 모았습니다.</p>` +
      (byName.size ? `<ul class="dg-setlist is-loose">${[...byName.values()].map((s) => `<li class="is-song has-cam"><div class="dg-setlist-t"><b>${esc(s.name)}</b></div><span class="dg-stage-links">${camButtons(s.list)}</span></li>`).join("")}</ul>` : "");
  }
  const others = dates.flatMap((d) => ((cams.get(d) || { other: [] }).other).map((c) => ({ c, d })));
  const otherHtml = others.length
    ? `<details class="dg-concert-other"><summary>기타 직캠 ${others.length}개</summary><ul>${others
        .map(({ c, d }) => `<li><a class="dg-yt" href="${esc(c.href)}" target="_blank" rel="noopener noreferrer" title="${esc(c.title)}">${multi ? `<time>${md(d)}</time>` : ""}${esc(shortTitle(c.title))}</a></li>`)
        .join("")}</ul></details>`
    : "";
  const count = total + others.length;
  return (
    `<article class="dg-concert${count ? " has-cam" : ""}">` +
    `<header><div><h4>${esc(name)}</h4><p>${esc(place)}</p></div><time>${year(dates)}. ${range(dates)}</time>${count ? `<span class="dg-concert-n">직캠 ${count}</span>` : ""}</header>` +
    body +
    otherHtml +
    `</article>`
  );
}

// 투어 하나 → 카드 묶음. 셋리스트 표에 없는 회차(예: 홍콩)는 나라·도시별로 따로 묶는다.
function concertCards(schedule, setlists, cams) {
  const covered = new Set(setlists.flatMap((l) => l.dates));
  const legs = setlists.map((l) => ({ name: l.leg || "전체 회차", dates: l.dates, items: l.items }));
  for (const s of schedule) {
    if (covered.has(s.date)) continue;
    const name = s.country && s.country !== "대한민국" ? s.country : s.city || "공연";
    const last = legs[legs.length - 1];
    if (last && last.extra === name) last.dates.push(s.date);
    else legs.push({ name, dates: [s.date], items: [], extra: name });
  }
  legs.sort((a, b) => (a.dates[0] || "").localeCompare(b.dates[0] || ""));
  // 곡 순서: 가장 최근 셋리스트의 순번, 거기 없는 곡은 그 전 셋리스트의 순번 (투어 안 셋리스트는 대체로 비슷하다)
  const order = new Map();
  for (const l of [...legs].reverse()) l.items.filter((i) => i.type === "song").forEach((s, i) => { const k = normSong(stripName(s.title)); if (!order.has(k)) order.set(k, i); });
  return `<div class="dg-concerts">${legs.map((l) => legCard(l.name, l.dates, schedule, l.items, cams, order)).join("")}</div>`;
}

module.exports = { cellText, parseSchedule, parseSetlists, splitSong, normSong, matchFancams, concertCards };

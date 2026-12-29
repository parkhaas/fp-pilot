/* FLOVER-FLIX — 연속 재생 큐 (순수 로직, DOM 없음)
   브라우저: window.FFPlaylist / Node 테스트: module.exports */

(() => {
  "use strict";

  const YT_LIST_MAX = 50; // YouTube watch_videos 임시 재생목록이 받는 최대 개수

  function createQueue(items, start = 0) {
    const list = items.slice();
    const q = {
      index: list.length ? Math.min(Math.max(0, start | 0), list.length - 1) : 0,
      length: list.length,
      items: list,
      current: () => list[q.index] || null,
      hasNext: () => q.index < list.length - 1,
      hasPrev: () => q.index > 0,
      goTo(i) {
        if (!Number.isInteger(i) || i < 0 || i >= list.length) return null;
        q.index = i;
        return list[i];
      },
      next: () => (q.hasNext() ? q.goTo(q.index + 1) : null),
      prev: () => (q.hasPrev() ? q.goTo(q.index - 1) : null),
    };
    return q;
  }

  function ytPlaylistUrl(items, start = 0) {
    const ids = items.slice(start, start + YT_LIST_MAX).map((v) => v.videoId);
    return "https://www.youtube.com/watch_videos?video_ids=" + ids.join(",");
  }

  const api = { createQueue, ytPlaylistUrl, YT_LIST_MAX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.FFPlaylist = api;
})();

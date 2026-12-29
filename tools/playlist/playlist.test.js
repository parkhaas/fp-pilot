const test = require("node:test");
const assert = require("node:assert/strict");
const { createQueue, ytPlaylistUrl } = require("../../assets/js/playlist");

const a = { videoId: "a" }, b = { videoId: "b" }, c = { videoId: "c" };

test("next moves forward and returns null at the end without moving", () => {
  const q = createQueue([a, b, c], 1);
  assert.equal(q.current(), b);
  assert.equal(q.next(), c);
  assert.equal(q.next(), null);
  assert.equal(q.index, 2);
  assert.equal(q.length, 3);
});

test("single item queue has no prev/next", () => {
  const q = createQueue([a]);
  assert.equal(q.hasNext(), false);
  assert.equal(q.hasPrev(), false);
  assert.equal(q.prev(), null);
  assert.equal(q.index, 0);
});

test("goTo rejects out of range and jumps in range", () => {
  const q = createQueue([a, b, c], 2);
  assert.equal(q.goTo(5), null);
  assert.equal(q.index, 2);
  assert.equal(q.goTo(0), a);
  assert.equal(q.index, 0);
  assert.equal(q.hasPrev(), false);
  assert.equal(q.hasNext(), true);
});

test("start index is clamped into range", () => {
  assert.equal(createQueue([a, b], 9).current(), b);
  assert.equal(createQueue([], 0).current(), null);
});

test("ytPlaylistUrl takes 50 ids from start", () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ videoId: "v" + i }));
  const ids = Array.from({ length: 50 }, (_, i) => "v" + (i + 5)).join(",");
  assert.equal(ytPlaylistUrl(items, 5), "https://www.youtube.com/watch_videos?video_ids=" + ids);
});

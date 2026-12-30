const test = require('node:test');
const assert = require('node:assert');
const { updateTrending } = require('../site-channels/trending');

const NOW = Date.parse('2026-12-28T12:00:00Z');
const DAY = 86400000;
const url = (n) => `video${String(n).padStart(6, '0')}`;

// matches: [game, views, days since upload, video number (default: its own)]
async function run(list, { dryRun, fail } = {}) {
  const matches = list.map(([GameId, , , n], i) => ({ _id: i, GameId, VideoUrl: url(n === undefined ? i : n) }));
  const saved = []; const asked = [];
  let query;
  const db = { collection: (name) => (name === 'matches'
    ? { find: (q) => { query = q; return { sort: () => ({ toArray: async () => matches }) }; } }
    : { updateOne: async (filter, { $set }) => { saved.push($set); } }) };
  const videoDetails = async (ids) => {
    if (fail) throw new Error('YouTube: quota');
    asked.push(ids.length);
    return ids.map((id) => {
      const [, views, days] = list[matches.findIndex((m) => m.VideoUrl === id)];
      return { id, views, title: 't', publishedAt: new Date(NOW - days * DAY) };
    });
  };
  const result = await updateTrending({ db, videoDetails, now: () => NOW, dryRun });
  return { ids: result.picked.map((m) => m.MatchId), saved, asked, query };
}

test('most viewed first, two per game before anything else', async () => {
  const { ids, saved, query } = await run([['sf', 10, 1], ['sf', 90, 1], ['sf', 80, 1], ['sf', 70, 1], ['t8', 20, 1], ['gg', 5, 1]]);
  assert.deepEqual(ids, [1, 2, 4, 5, 3, 0]);
  assert.deepEqual(saved[0].Matches[0], { MatchId: 1, GameId: 'sf', VideoUrl: url(1), Views: 90 });
  assert.equal(query.createdAt.$gte.getTime(), NOW - 7 * DAY);
});

test('old uploads added this week are left out, and a video counts once', async () => {
  const { ids } = await run([['sf', 900, 8], ['sf', 50, 2, 50], ['sf', 50, 2, 50], ['t8', 10, 6]]);
  assert.deepEqual(ids, [1, 3]);
});

test('asks for 50 videos at a time and saves 12', async () => {
  const { asked, saved } = await run(Array.from({ length: 120 }, (_, i) => ['sf', i, 1]));
  assert.deepEqual(asked, [50, 50, 20]);
  assert.equal(saved[0].Matches.length, 12);
});

test('keeps the last list when there is nothing new, YouTube fails or it is a dry run', async () => {
  assert.equal((await run([['sf', 900, 8]])).saved.length, 0);
  assert.equal((await run([['sf', 900, 1]], { dryRun: true })).saved.length, 0);
  await assert.rejects(run([['sf', 900, 1]], { fail: true }), /quota/);
});

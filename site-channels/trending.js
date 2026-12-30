// Picks the site's "Trending this week" matches: the most viewed on YouTube out
// of those uploaded in the last 7 days. The site reads the saved list.

const WEEK = 7 * 24 * 60 * 60 * 1000;
const SAVED = 12; // the pages show 6; the rest cover for matches deleted since
const PER_GAME = 2; // or the biggest game would fill the whole list

// Takes matches sorted by views. Each game's top few come first, then the rest
// fill any places left, both by views.
function pickTrending(ranked, { size = SAVED, perGame = PER_GAME } = {}) {
  const taken = {};
  const first = [];
  const spare = [];
  for (const match of ranked) {
    const game = String(match.GameId);
    taken[game] = (taken[game] || 0) + 1;
    (taken[game] <= perGame ? first : spare).push(match);
  }
  return [...first, ...spare].slice(0, size);
}

async function updateTrending({ db, videoDetails, now = Date.now, dryRun = false }) {
  const since = new Date(now() - WEEK);
  // A video uploaded this week can only have been added this week.
  const matches = await db.collection('matches')
    .find({ createdAt: { $gte: since }, Origin: { $ne: 'user-submitted' } })
    .sort({ _id: 1 })
    .toArray();

  // One match per video, so a compilation doesn't take several places.
  const byVideo = new Map();
  for (const match of matches) {
    if (/^[\w-]{11}$/.test(match.VideoUrl || '') && !byVideo.has(match.VideoUrl)) byVideo.set(match.VideoUrl, match);
  }

  const ids = [...byVideo.keys()];
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) videos.push(...await videoDetails(ids.slice(i, i + 50)));

  const ranked = videos
    .filter((video) => video.publishedAt >= since)
    .sort((a, b) => b.views - a.views)
    .map((video) => {
      const { _id, GameId } = byVideo.get(video.id);
      return { MatchId: _id, GameId, VideoUrl: video.id, Views: video.views, Title: video.title };
    });
  const picked = pickTrending(ranked);

  // With nothing new, last week's list is better than an empty section.
  if (picked.length && !dryRun) {
    await db.collection('trending-matches').updateOne(
      { _id: 'week' },
      { $set: { Matches: picked.map(({ Title, ...match }) => match), UpdatedAt: new Date(now()) } },
      { upsert: true },
    );
  }
  return { checked: ids.length, picked };
}

module.exports = { updateTrending, pickTrending };

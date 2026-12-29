// Searches YouTube for online matches, tournament matches and montages of the
// games on the site.
//
// A channel that posts them regularly is suggested on the Import channels page,
// and nothing is imported from it until an admin adds it. A good video on any
// other channel goes to the Import review page.
//
// Each run does the searches that have waited longest, so all games get their
// turn within the daily YouTube quota. `discovery-log` remembers when each
// search was made and each channel was looked at.

const { ObjectId } = require('mongodb');
const { parseDescription, parseReplayTitle } = require('./parse');
const { guessGame } = require('./match');
const { isMontage, readMontage } = require('./montage');
const { isReplay } = require('./importer');

const DAY = 24 * 60 * 60 * 1000;
const SEARCHES = [
  { kind: 'replays', words: 'high level replays', days: 30, duration: 'medium' },
  { kind: 'replays', words: 'ranked match vs', days: 30, duration: 'medium' },
  { kind: 'tournaments', words: 'tournament top 8', days: 30, duration: 'long' },
  { kind: 'tournaments', words: 'weekly tournament timestamps', days: 30, duration: 'long' },
  { kind: 'montages', words: 'montage', days: 365, duration: 'any' },
];
const REPEAT_DAYS = 4;
const REPEAT_DAYS_QUIET = 21; // games with nothing new on the site lately
const QUIET_AFTER_DAYS = 120;
const RECHECK_CHANNEL_DAYS = 60;
const AT_ONCE = 8;

// How many of a channel's latest 50 uploads must fit, and how recent the newest
// of those must be, before it is worth suggesting.
const ENOUGH = {
  tournaments: { count: 3, days: 45 },
  replays: { count: 10, days: 45 },
  montages: { count: 3, days: 240 },
};

function assessChannel(uploads, shared, now) {
  const fits = { tournaments: [], replays: [], montages: [] };
  for (const video of uploads) {
    const guess = (clips) => guessGame(clips, shared.charactersByGame, video.title, shared.games);
    const listed = parseDescription(video.description).filter((c) => c.team1.length);
    const title = parseReplayTitle(video.title);
    let kind = null;
    let gameId = null;
    if (listed.length >= 3) [kind, gameId] = ['tournaments', guess(listed)];
    else if (title.length && isReplay(video)) [kind, gameId] = ['replays', guess(title)];
    else if (isMontage(video)) [kind, gameId] = ['montages', (readMontage(video, shared) || {}).gameId];
    if (kind && gameId) fits[kind].push({ video, gameId });
  }

  const [kind, found] = Object.entries(fits).sort((a, b) => b[1].length - a[1].length)[0];
  const newest = Math.max(...found.map((f) => +f.video.publishedAt));
  if (found.length < ENOUGH[kind].count || now - newest > ENOUGH[kind].days * DAY) return null;

  const perGame = new Map();
  found.forEach((f) => perGame.set(f.gameId, (perGame.get(f.gameId) || 0) + 1));
  const [mainGame, inMain] = [...perGame].sort((a, b) => b[1] - a[1])[0];
  // Replays are read one game at a time, so a real mix can't be imported.
  if (kind === 'replays' && inMain < found.length * 0.7) return null;
  return {
    kind,
    gameId: kind === 'replays' || perGame.size === 1 ? mainGame : null,
    matching: found.length,
    checked: uploads.length,
    samples: found.slice(0, 3).map(({ video }) => ({ VideoId: video.id, Title: video.title })),
  };
}

// `services`: searchVideos, latestUploads, videoDetails.
function createDiscovery({ db, importer, services, skipChannels = [], dryRun = false, log = console.log, now = () => Date.now() }) {
  const collection = (name) => db.collection(name);
  const remember = (key) => (dryRun ? null : collection('discovery-log').updateOne(
    { _id: key }, { $set: { At: new Date(now()) } }, { upsert: true },
  ));

  async function dueSearches(games, limit, only) {
    const since = new Date(now() - QUIET_AFTER_DAYS * DAY);
    const [logged, ...active] = await Promise.all([
      collection('discovery-log').find({}).toArray(),
      ...['matches', 'tournament-matches'].map((name) => collection(name).distinct('GameId', { createdAt: { $gte: since } })),
    ]);
    const busy = new Set(active.flat().map(String));
    const at = new Map(logged.map((l) => [l._id, +l.At]));
    const searches = games.flatMap((game) => SEARCHES.map((s) => {
      const query = `${game.Title} ${s.words}`;
      const wait = (busy.has(String(game._id)) ? REPEAT_DAYS : REPEAT_DAYS_QUIET) * DAY;
      // Never made counts as longest overdue, current games first.
      const last = at.get(`search:${query}`) || 0;
      return { ...s, query, game, late: (now() - last) / wait };
    }));
    const due = searches.filter((s) => (only ? only.test(s.query) : s.late >= 1)).sort((a, b) => b.late - a.late);
    return { due: due.slice(0, limit), checked: at };
  }

  async function run({ limit = 12, only = null } = {}) {
    const shared = await importer.loadShared();
    const { due, checked } = await dueSearches(shared.games, limit, only);
    const known = new Set([
      ...skipChannels,
      ...(await collection('import-channels').find({}).toArray()).map((c) => c.YoutubeId),
    ]);
    const totals = { searches: 0, looked: 0, suggested: 0, held: 0 };
    const seen = new Set();
    let stopped = null;

    for (const search of due) {
      try {
        const found = (await services.searchVideos({
          query: search.query, duration: search.duration, since: new Date(now() - search.days * DAY),
        })).filter((v) => !seen.has(v.id));
        found.forEach((v) => seen.add(v.id));
        totals.searches++;
        log(`\n"${search.query}": ${found.length} videos`);

        const fresh = [...new Set(found.map((v) => v.channelId))].filter((channelId) => !known.has(channelId)
          && now() - (checked.get(`channel:${channelId}`) || 0) >= RECHECK_CHANNEL_DAYS * DAY);
        for (const [channelId, uploads] of await uploadsOf(fresh)) {
          totals.looked++;
          const fit = uploads.length ? assessChannel(uploads, shared, now()) : null;
          if (fit) {
            await suggest(channelId, uploads[0].channelTitle, fit, search, shared);
            known.add(channelId);
            totals.suggested++;
          } else {
            await remember(`channel:${channelId}`);
            checked.set(`channel:${channelId}`, now());
          }
        }

        // Channels that are added or suggested bring in their own videos.
        const loose = found.filter((v) => !known.has(v.channelId)).map((v) => v.id);
        const videos = loose.length ? await services.videoDetails(loose) : [];
        const wanted = search.kind === 'montages' ? videos.filter(isMontage) : videos;
        totals.held += (await importer.runFound(search.kind, wanted)).held;
        await remember(`search:${search.query}`);
      } catch (error) {
        if (!/quota/i.test(error.message)) throw error;
        stopped = error;
        break;
      }
    }
    if (stopped) log('\nToday\'s YouTube quota is used up. The remaining searches are done next time.');
    return totals;
  }

  async function uploadsOf(channelIds) {
    const all = [];
    for (let i = 0; i < channelIds.length; i += AT_ONCE) {
      all.push(...await Promise.all(channelIds.slice(i, i + AT_ONCE).map(async (channelId) => {
        try {
          return [channelId, await services.latestUploads(channelId)];
        } catch (error) {
          // A channel can be deleted while its videos are still in the search.
          if (/quota/i.test(error.message)) throw error;
          return [channelId, []];
        }
      })));
    }
    return all;
  }

  async function suggest(channelId, name, fit, search, shared) {
    const game = shared.games.find((g) => String(g._id) === fit.gameId);
    log(`  suggested: ${name} (${fit.kind}, ${game ? game.Title : 'several games'}, ${fit.matching} of ${fit.checked} uploads fit), e.g. ${fit.samples[0].Title}`);
    if (dryRun) return;
    const time = new Date(now());
    // Only ever inserts: an admin may have added this channel in the meantime.
    await collection('import-channels').updateOne({ YoutubeId: channelId }, {
      $setOnInsert: {
        Name: name,
        Kind: fit.kind,
        GameId: fit.gameId ? new ObjectId(fit.gameId) : null,
        Hint: '',
        Status: 'suggested',
        Enabled: false,
        Found: { Matching: fit.matching, Checked: fit.checked, Samples: fit.samples, Search: search.query },
        createdAt: time,
        updatedAt: time,
      },
    }, { upsert: true });
  }

  return { run };
}

module.exports = { createDiscovery, assessChannel };

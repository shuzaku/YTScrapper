// Imports videos from the channels added on the site's Import channels page, and
// single videos found by discover.js.
//
// Clips the matcher is sure about are saved straight to the site. The rest are
// kept in `import-videos` for an admin to approve on the Import review page.
// `import-videos` also remembers which videos were handled.

const { ObjectId } = require('mongodb');
const { parseVideo, parseCompilation, parseReplayTitle, startggSlugs, stageNote } = require('./parse');
const match = require('./match');
const { findTournament, nextInSeries, suggestName } = require('./find-tournament');
const { extrasFor } = require('./extras');
const { isMontage, readMontage } = require('./montage');

const DAY = 24 * 60 * 60 * 1000;
// How far back a tournament channel is read when it is first added.
const LOOK_BACK_DAYS = 30;
// Timestamps and brackets often arrive days after the video, so wait this long
// before asking an admin which tournament it is.
const WAIT_DAYS = 10;
const MIN_REPLAY_SECONDS = 4 * 60; // leaves out Shorts
// Titles are read a few at a time and saved in between, so a run that is stopped
// keeps what it has read.
const TITLES_AT_A_TIME = 10;
const MIN_FOUND_MONTAGE_VIEWS = 500;
const FOUND = 'Found by the YouTube search, on a channel you have not added';

const isReplay = (video) => video.seconds >= MIN_REPLAY_SECONDS && /\bvs?\b/i.test(video.title);
const id = (value) => (value ? new ObjectId(String(value)) : null);

// `services` holds everything that reaches outside the database, so tests can
// replace it: latestUploads, fetchBrackets, parseTitles, nickname.
function createImporter({ db, services, adminId, dryRun = false, log = console.log, now = () => Date.now() }) {
  const collection = (name) => db.collection(name);
  let shared = null;

  // Read once per run and used for every channel.
  async function loadShared() {
    if (shared) return shared;
    const [games, characters, players, tournaments, separated] = await Promise.all([
      collection('games').find({}, { projection: { Title: 1, Abbreviation: 1 } }).toArray(),
      collection('characters').find({}, { projection: { Name: 1, GameId: 1 } }).toArray(),
      collection('players').find({}, { projection: { Name: 1 } }).toArray(),
      collection('tournaments').find({ GameId: { $ne: null } }, {
        projection: {
          Name: 1, GameId: 1, EventDate: 1, EndDate: 1, StartggSlug: 1, SyncStatus: 1,
          LiquipediaUrl: 1, Location: 1, Tier: 1, Series: 1, LogoUrl: 1,
        },
      }).toArray(),
      collection('tournament-entrants').find({ NotPlayerId: { $ne: null } }, {
        projection: { StartggPlayerId: 1, NotPlayerId: 1 },
      }).toArray(),
    ]);
    const charactersByGame = new Map();
    for (const character of characters) {
      const gameId = String(character.GameId);
      if (!charactersByGame.has(gameId)) charactersByGame.set(gameId, []);
      charactersByGame.get(gameId).push(character);
    }
    shared = { games, charactersByGame, tournaments, players: match.buildPlayerFinder(
      players, separated.map((s) => ({ account: s.StartggPlayerId, playerId: s.NotPlayerId })),
    ), brackets: new Map() };
    return shared;
  }

  async function loadBracket(tournament) {
    const key = String(tournament._id);
    if (!shared.brackets.has(key)) {
      const [entrants, sets] = await Promise.all([
        collection('tournament-entrants').find({ TournamentId: tournament._id }, {
          projection: { RawName: 1, PlayerId: 1, MatchMethod: 1, StartggPlayerId: 1 },
        }).toArray(),
        collection('tournament-sets').find({ TournamentId: tournament._id }, {
          projection: { Entrant1Id: 1, Entrant2Id: 1, RoundText: 1, CompletedAt: 1 },
        }).toArray(),
      ]);
      shared.brackets.set(key, match.buildBracket(tournament, entrants, sets));
    }
    return shared.brackets.get(key);
  }

  function resolve(clips, bracket, gameId) {
    const characters = shared.charactersByGame.get(String(gameId)) || [];
    const find = match.buildCharacterFinder(characters, (name) => services.nickname(name, String(gameId)));
    return match.resolveClips(clips, bracket, find, shared.players, extrasFor(gameId));
  }

  async function unseen(videos, publishedIn) {
    const ids = videos.map((v) => v.id);
    const [handled, published] = await Promise.all([
      collection('import-videos').find({ VideoId: { $in: ids } }, { projection: { VideoId: 1 } }).toArray(),
      Promise.all(Object.entries(publishedIn).map(([name, field]) =>
        collection(name).find({ [field]: { $in: ids } }, { projection: { [field]: 1 } }).toArray()
          .then((docs) => docs.map((d) => d[field])))),
    ]);
    const seen = new Set([...handled.map((h) => h.VideoId), ...published.flat()]);
    return videos.filter((v) => !seen.has(v.id));
  }

  // --- Tournament channels ---------------------------------------------------

  async function tournamentVideo(channel, video, counts) {
    const clips = parseVideo(video);
    const age = now() - video.publishedAt;
    if (!clips.length) return;

    const fixedGame = channel.GameId ? String(channel.GameId) : null;
    const guessed = fixedGame || match.guessGame(clips, shared.charactersByGame, video.title, shared.games);
    // Not a game on the site, so there is nowhere to put it.
    if (!guessed) {
      log(`  skipped, no game on the site fits: ${video.title}`);
      return;
    }
    const found = await findTournament({ video, clips, gameId: guessed, tournaments: shared.tournaments, loadBracket });
    let tournament = found && found.tournament;
    let isNew = false;
    let suggested = '';
    if (!tournament) {
      const next = nextInSeries({ video, gameId: guessed, tournaments: shared.tournaments });
      // A found video waits for an admin, so its tournament is only suggested.
      if (next && channel.fromSearch) suggested = next.Name;
      else if (next) {
        tournament = { _id: new ObjectId(), ...next, BracketFilters: [] };
        isNew = true;
      }
    }

    const listed = clips.some((c) => c.clipStart);
    if (!tournament) {
      // A lone "A vs B" title with no known tournament is probably not one.
      if (!listed) return;
      if (age < WAIT_DAYS * DAY && !channel.fromSearch) {
        counts.waiting++;
        log(`  waiting for its tournament: ${video.title}`);
        return;
      }
    }

    const gameId = (tournament && tournament.GameId) || guessed;
    let bracket = found && found.bracket;
    if (tournament && !bracket) bracket = await linkedBracket(video, clips);
    const resolved = resolve(clips, bracket, gameId);
    const entries = resolved.map((clip) => toEntry(clip, tournament ? [] : ['The tournament could not be found']));

    await save({
      channel, video, counts, entries, gameId, tournament, newTournament: isNew ? tournament : null,
      suggestedName: tournament ? '' : suggested || suggestName({ video, gameId, ...shared }),
    });
  }

  function gameNames() {
    const names = shared.games.flatMap((g) => [g.Title, g.Abbreviation]).filter((n) => n && n.length >= 3)
      .sort((x, y) => y.length - x.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  }

  async function linkedBracket(video, clips) {
    const links = startggSlugs(video.description);
    const link = links.find((l) => l.event) || links[0];
    if (!link) return null;
    try {
      return match.chooseBracket(await services.fetchBrackets(link), clips, { linked: true });
    } catch (error) {
      // The names alone are enough to go on.
      log(`  bracket not available (${error.message})`);
      return null;
    }
  }

  // --- Replay channels -------------------------------------------------------

  async function replayVideos(channel, uploads, counts) {
    const gameId = String(channel.GameId);
    const characters = shared.charactersByGame.get(gameId) || [];
    const names = characters.map((c) => c.Name);
    const findCharacter = match.buildCharacterFinder(characters);

    // Compilations list their matches in the description. The rest are one
    // match each, read from the title.
    const videos = [];
    for (const video of uploads) {
      const clips = parseCompilation(video, (name) => !!findCharacter(name));
      if (clips.length) {
        await save({ channel, video, counts, gameId, entries: resolve(clips, null, gameId).map((clip) => toEntry(clip)) });
      } else if (isReplay(video)) videos.push(video);
    }

    const failures = [];
    for (let i = 0; i < videos.length; i += TITLES_AT_A_TIME) {
      await replayBatch(channel, videos.slice(i, i + TITLES_AT_A_TIME), { gameId, names, failures, counts });
    }
    if (failures.length) throw new Error(`${failures.length} title(s) could not be read: ${failures[0]}`);
  }

  async function replayBatch(channel, videos, { gameId, names, failures, counts }) {
    const parsed = await services.parseTitles(videos.map((video) => ({
      title: video.title,
      description: video.description,
      characterNames: names,
      channelHint: channel.Hint || null,
      cacheKey: `${gameId}::${video.id}`,
    })), failures);

    for (const [i, video] of videos.entries()) {
      if (!parsed[i]) continue; // unreadable today, tried again tomorrow
      const { isMatchVideo, team1, team2 } = parsed[i];
      const isMatch = isMatchVideo && team1.length && team2.length;
      const entries = isMatch
        ? resolve([{ seconds: 0, clipStart: '', clipEnd: '', text: video.title, team1, team2 }], null, gameId)
          .map((clip) => toEntry(clip))
        : [];
      await save({ channel, video, counts, entries, gameId });
    }
  }

  // --- Montages --------------------------------------------------------------

  async function montageVideo(channel, video, counts) {
    const read = readMontage(video, { ...shared, gameId: channel.GameId && String(channel.GameId) });
    if (!read) return;
    const { gameId, players, characterIds, reasons } = read;
    const entry = toEntry({
      text: video.title, clipStart: '', clipEnd: '', reasons, team2: [],
      team1: players.map((p) => ({ ...p, characterIds })),
    });
    await save({ channel, video, counts, entries: [entry], gameId });
  }

  // --- Videos found by search ------------------------------------------------

  // Everything found is held, and only kept at all if it involves players the
  // site already has, so the review page doesn't fill up with strangers' games.
  async function runFound(kind, videos) {
    await loadShared();
    const counts = { published: 0, held: 0, waiting: 0, reasons: {} };
    // Not the saved `Found` field: channels an admin has added have that one too.
    const source = (video) => ({ fromSearch: true, _id: null, Name: video.channelTitle, YoutubeId: video.channelId, Kind: kind });
    if (kind === 'tournaments') {
      for (const video of await unseen(videos, { 'tournament-matches': 'VideoUrl' })) await tournamentVideo(source(video), video, counts);
    } else if (kind === 'montages') {
      for (const video of await unseen(videos, { montages: 'VideoUrl' })) await montageVideo(source(video), video, counts);
    } else {
      for (const video of await unseen(videos.filter(isReplay), { videos: 'Url', matches: 'VideoUrl' })) {
        // "SF6 Punk (Cammy) vs ..." is not a player called "SF6 Punk".
        const clips = parseReplayTitle(video.title.replace(gameNames(), ' '));
        const gameId = clips.length && match.guessGame(clips, shared.charactersByGame, video.title, shared.games);
        if (gameId) await save({ channel: source(video), video, counts, gameId, entries: resolve(clips, null, gameId).map((c) => toEntry(c)) });
      }
    }
    return counts;
  }

  // --- Saving ----------------------------------------------------------------

  function toEntry(clip, extraReasons = []) {
    const reasons = [...new Set([...extraReasons, ...clip.reasons])];
    const team = (players) => players.map((p) => ({
      // Without a name the clip can't be approved until an admin picks the player.
      // With it, approving would find the wrong person's page again.
      Name: p.isOther ? '' : p.name, PlayerId: id(p.playerId), CharacterIds: p.characterIds.map(id),
    }));
    return {
      _id: new ObjectId(),
      Status: reasons.length ? 'held' : 'published',
      Text: clip.text,
      ClipStart: clip.clipStart,
      ClipEnd: clip.clipEnd,
      SecondaryNotes: clip.roundText || '',
      Team1: team(clip.team1),
      Team2: team(clip.team2),
      Reasons: reasons,
      MatchId: reasons.length ? null : new ObjectId(),
    };
  }

  async function save({ channel, video, counts, entries, gameId, tournament = null, newTournament = null, suggestedName = '' }) {
    if (channel.fromSearch) {
      const known = (team) => team.length && team.every((p) => p.PlayerId && p.CharacterIds.length);
      const worthwhile = channel.Kind === 'montages'
        ? (e) => e.Team1.some((p) => p.PlayerId)
        : (e) => known(e.Team1) && known(e.Team2);
      if (!entries.some(worthwhile)) return;
      entries.forEach((e) => Object.assign(e, { Status: 'held', MatchId: null, Reasons: [FOUND, ...e.Reasons] }));
    }
    const sure = entries.filter((e) => e.Status === 'published');
    const held = entries.length - sure.length;
    counts.published += sure.length;
    counts.held += held;
    if (entries.length) {
      log(`  ${sure.length} published, ${held} held: ${video.title}${tournament ? ` -> ${tournament.Name}${newTournament ? ' (new)' : ''}` : ''}`);
    }
    entries.flatMap((e) => e.Reasons).forEach((reason) => {
      const kind = reason.replace(/".*?"/g, '"..."');
      counts.reasons[kind] = (counts.reasons[kind] || 0) + 1;
    });
    // Later editions this run build on this one, so remember it in a dry run too.
    if (newTournament) shared.tournaments.push(newTournament);
    if (dryRun) return;

    const time = new Date(now());
    const doc = {
      _id: new ObjectId(),
      VideoId: video.id,
      Title: video.title,
      PublishedAt: video.publishedAt,
      ChannelId: channel._id,
      ChannelName: channel.Name,
      ChannelYoutubeId: channel.YoutubeId,
      CreatorId: id(channel.CreatorId),
      Kind: channel.Kind,
      GameId: id(gameId),
      TournamentId: tournament ? tournament._id : null,
      SuggestedTournament: suggestedName,
      Stage: channel.Kind === 'tournaments' ? stageNote(video.title) : '',
      Entries: entries,
      // Until everything below is written. An interrupted run is picked up by
      // finishInterrupted, so clips are neither lost nor saved twice.
      Status: 'saving',
      createdAt: time,
      updatedAt: time,
    };
    if (newTournament) doc.NewTournament = newTournament;
    await collection('import-videos').insertOne(doc);
    await finish(doc);
  }

  async function finish(doc) {
    const insertMissing = async (name, docs) => {
      if (!docs.length) return;
      const there = await collection(name).find({ _id: { $in: docs.map((d) => d._id) } }, { projection: { _id: 1 } }).toArray();
      const have = new Set(there.map((d) => String(d._id)));
      const missing = docs.filter((d) => !have.has(String(d._id)));
      const time = new Date(now());
      if (missing.length) await collection(name).insertMany(missing.map((d) => ({ ...d, createdAt: time, updatedAt: time })));
    };

    if (doc.NewTournament) await insertMissing('tournaments', [doc.NewTournament]);
    const sure = doc.Entries.filter((e) => e.Status === 'published');
    if (doc.Kind === 'tournaments') {
      await insertMissing('tournament-matches', sure.map((entry) => tournamentMatch(doc, entry)));
    } else if (doc.Kind === 'montages') {
      await insertMissing('montages', sure.map((entry) => montage(doc, entry)));
    } else {
      await insertMissing('matches', sure.map((entry) => replayMatch(doc, entry)));
      // The video shares the import record's id, so this can't add it twice.
      if (sure.length) await insertMissing('videos', [replayVideo(doc)]);
    }
    const status = doc.Entries.some((e) => e.Status === 'held') ? 'review' : 'done';
    await collection('import-videos').updateOne(
      { _id: doc._id },
      { $set: { Status: status, updatedAt: new Date(now()) }, $unset: { NewTournament: '' } },
    );
  }

  const teams = (entry) => {
    const team = (players, slot) => players.map((p) => ({ Slot: slot, Id: p.PlayerId, CharacterIds: p.CharacterIds }));
    return { Team1Players: team(entry.Team1, 1), Team2Players: team(entry.Team2, 2) };
  };

  function tournamentMatch(doc, entry) {
    return {
      _id: entry.MatchId,
      TournamentId: doc.TournamentId,
      GameId: doc.GameId,
      VideoUrl: doc.VideoId,
      VideoPlatform: 'Youtube',
      ...teams(entry),
      ClipStart: entry.ClipStart,
      ClipEnd: entry.ClipEnd,
      ...(doc.Stage ? { Notes: doc.Stage } : {}),
      ...(entry.SecondaryNotes ? { SecondaryNotes: entry.SecondaryNotes } : {}),
    };
  }

  function replayMatch(doc, entry) {
    return {
      _id: entry.MatchId,
      VideoUrl: doc.VideoId,
      GameId: doc.GameId,
      ...teams(entry),
      ...(entry.ClipStart ? { StartTime: entry.ClipStart, EndTime: entry.ClipEnd } : {}),
      SubmittedBy: id(adminId),
      UpdatedBy: id(adminId),
      PublishedAt: doc.PublishedAt,
    };
  }

  function montage(doc, entry) {
    const time = new Date(now());
    return {
      _id: entry.MatchId,
      Players: entry.Team1.map((p) => p.PlayerId),
      Characters: entry.Team1[0].CharacterIds,
      VideoUrl: doc.VideoId,
      GameId: doc.GameId,
      Created: time,
      Updated: time,
      SubmittedBy: id(adminId),
    };
  }

  function replayVideo(doc) {
    return {
      _id: doc._id,
      Url: doc.VideoId,
      ContentType: 'Match',
      VideoType: 'youtube',
      GameId: doc.GameId,
      ContentCreatorId: doc.CreatorId,
      PublishedAt: doc.PublishedAt,
    };
  }

  async function finishInterrupted() {
    if (dryRun) return;
    for (const doc of await collection('import-videos').find({ Status: 'saving' }).toArray()) await finish(doc);
  }

  async function runChannel(channel) {
    await loadShared();
    const counts = { published: 0, held: 0, waiting: 0, reasons: {} };
    let error = null;
    try {
      const uploads = await services.latestUploads(channel.YoutubeId);
      if (channel.Kind === 'tournaments') {
        const recent = uploads.filter((v) => now() - v.publishedAt < LOOK_BACK_DAYS * DAY);
        const videos = await unseen(recent, { 'tournament-matches': 'VideoUrl' });
        // Oldest first, so a series' missed editions are added in order.
        for (const video of videos.sort((a, b) => a.publishedAt - b.publishedAt)) {
          await tournamentVideo(channel, video, counts);
        }
      } else if (channel.Kind === 'montages') {
        const videos = await unseen(uploads.filter(isMontage), { montages: 'VideoUrl' });
        for (const video of videos) await montageVideo(channel, video, counts);
      } else {
        const long = uploads.filter((v) => v.seconds >= MIN_REPLAY_SECONDS);
        const videos = await unseen(long, { videos: 'Url', matches: 'VideoUrl' });
        if (videos.length) await replayVideos(channel, videos, counts);
      }
    } catch (e) {
      error = e;
    }
    if (!dryRun) {
      await collection('import-channels').updateOne({ _id: channel._id }, {
        $set: { LastRunAt: new Date(now()),
          LastResult: { published: counts.published, held: counts.held, waiting: counts.waiting },
          LastError: error ? error.message : null },
      });
    }
    if (error) throw error;
    return counts;
  }

  return { runChannel, runFound, finishInterrupted, loadShared };
}

module.exports = { createImporter, isReplay };

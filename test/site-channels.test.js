// No database or network: collections are in-memory lists and every outside
// service is faked.
const test = require('node:test');
const assert = require('node:assert');
const { ObjectId } = require('mongodb');
const { parseVideo, parseDescription, parseReplayTitle, roundKey, startggSlugs, stageNote } = require('../site-channels/parse');
const { buildCharacterFinder } = require('../site-channels/match');
const { fetchBrackets } = require('../site-channels/startgg');
const { createImporter } = require('../site-channels/importer');
const { createDiscovery } = require('../site-channels/discover');
const { readMontage } = require('../site-channels/montage');

const NOW = Date.parse('2026-12-28T12:00:00Z');
const DAY = 86400000;
const oid = () => new ObjectId();

function memoryDb(data) {
  const same = (a, b) => String(a) === String(b);
  const fits = (doc, filter) => Object.entries(filter).every(([k, want]) => {
    if (want && want.$in) return want.$in.some((w) => same(w, doc[k]));
    if (want && typeof want === 'object' && '$ne' in want) return doc[k] !== want.$ne && doc[k] !== undefined;
    return same(doc[k], want);
  });
  return {
    data,
    collection(name) {
      const docs = (data[name] = data[name] || []);
      return {
        find: (filter) => ({ toArray: async () => docs.filter((d) => fits(d, filter)) }),
        insertOne: async (doc) => { docs.push(structuredCloneIds(doc)); },
        insertMany: async (list) => {
          if (data.failInsert === name) { data.failInsert = null; throw new Error('connection lost'); }
          docs.push(...list);
        },
        distinct: async (field) => [...new Set(docs.map((d) => d[field]))],
        updateOne: async (filter, { $set, $unset = {}, $setOnInsert }, { upsert } = {}) => {
          const doc = docs.find((d) => fits(d, filter));
          if (!doc) {
            if (upsert) docs.push({ _id: oid(), ...filter, ...$set, ...$setOnInsert });
            return;
          }
          Object.assign(doc, $set);
          Object.keys($unset).forEach((k) => delete doc[k]);
        },
      };
    },
  };
}
const structuredCloneIds = (doc) => ({ ...doc });

function world() {
  const game = { _id: oid(), Title: 'Street Fighter 6', Abbreviation: 'SF6' };
  const character = (Name) => ({ _id: oid(), Name, GameId: String(game._id) });
  const player = (Name) => ({ _id: oid(), Name });
  const data = {
    games: [game],
    characters: ['Luke', 'Terry', 'Ken', 'E. Honda'].map(character),
    players: ['Alpha', 'Bravo Kid', 'Charlie'].map(player),
    tournaments: [{
      _id: oid(), Name: 'TNS Street Fighter 6 #10', GameId: game._id, EventDate: new Date('2026-12-18'), Tier: 4, Location: 'Online',
    }],
    'tournament-entrants': [], 'tournament-sets': [], 'tournament-matches': [], matches: [], videos: [],
    'import-videos': [], 'import-channels': [],
  };
  const channel = { _id: oid(), Name: 'TNS', YoutubeId: 'UC1', Kind: 'tournaments', CreatorId: oid(), Status: 'added',
    // The site saves this on every channel, not only those the search found.
    Found: { Samples: [] } };
  data['import-channels'].push(channel);
  return { data, game, channel };
}

const video = (over = {}) => ({
  id: 'vid00000001', title: 'TNS Street Fighter 6 #11 Pools', channelTitle: 'Tampa', seconds: 4000,
  publishedAt: new Date(NOW - DAY),
  description: '0:00 Alpha (Luke) vs. bravokid (Terry)\n10:00 Charlie (Ken) vs Newcomer (Luke)\n20:00 Losers Final\n30:00 Grand Final',
  ...over,
});

async function run(w, videos, services = {}) {
  const db = memoryDb(w.data);
  const importer = createImporter({
    db, adminId: String(oid()), log: () => {}, now: () => NOW,
    services: { latestUploads: async () => videos, fetchBrackets: async () => [], parseTitles: async () => [], nickname: () => null, ...services },
  });
  await importer.finishInterrupted();
  return importer.runChannel(w.channel);
}

test('timestamps, tag teams, sponsors and hidden rounds are read', () => {
  const clips = parseDescription([
    '0:00:00 - Intro', '2:30 - RS|JustEvan (Byakuya) vs Big Black (Hyde)', '9:00 A1 (Jinx) VS Toshi // Haru (Jinx / Vi)',
    '1:01:05 Losers Semis', '11:00am-4:00pm - Pools',
  ].join('\n'));
  assert.deepEqual(clips.map((c) => [c.clipStart, c.clipEnd]), [['2:30', '9:00'], ['9:00', '1:01:05'], ['1:01:05', '']]);
  assert.equal(clips[0].team1[0].name, 'JustEvan');
  assert.deepEqual(clips[1].team2, [{ name: 'Toshi', characters: ['Jinx'] }, { name: 'Haru', characters: ['Vi'] }]);
  assert.equal(clips[2].round, 'losers-semi');
});

test('round names agree however they are spelled', () => {
  assert.equal(roundKey('Losers Semifinal'), roundKey('Losers Semi-Final'));
  assert.equal(roundKey('Losers Quarters A'), roundKey('Losers Quarter-Final'));
  assert.notEqual(roundKey('Grand Final'), roundKey('Grand Final Reset'));
  assert.equal(stageNote('Evo Top 8'), 'Top 8');
  assert.equal(stageNote('Pools Top 8'), '');
  assert.equal(parseVideo({ title: 'How to anti-air', description: 'x' }).length, 0);
  assert.equal(startggSlugs('https://www.start.gg/tournament/a-1/event/sf6')[0].event, 'tournament/a-1/event/sf6');
});

test('characters are found by part of a name but never guessed between two', () => {
  const find = buildCharacterFinder(['Aang', 'Avatar Aang', 'Heihachi Mishima', 'Ganacci', 'Kazuya Mishima'].map((Name) => ({ _id: Name, Name })));
  assert.equal(find('aang').Name, 'Aang');
  assert.equal(find('Heihachi').Name, 'Heihachi Mishima');
  assert.equal(find('Salvatore Ganacci').Name, 'Ganacci');
  assert.equal(find('Mishima'), null);
});

test('sure clips are published, the rest wait, and the next weekly is added', async () => {
  const w = world();
  const counts = await run(w, [video()]);
  assert.equal(counts.published, 1);
  assert.equal(counts.held, 3);
  const added = w.data.tournaments[1];
  assert.equal(added.Name, 'TNS Street Fighter 6 #11');
  assert.equal(added.EventDate.toISOString().slice(0, 10), '2026-12-26');
  const [match] = w.data['tournament-matches'];
  assert.equal(String(match.TournamentId), String(added._id));
  assert.equal(String(match.Team2Players[0].Id), String(w.data.players[1]._id));
  assert.deepEqual([match.ClipStart, match.ClipEnd, match.Team1Players[0].Slot, match.Team2Players[0].Slot], ['0:00', '10:00', 1, 2]);
  const [doc] = w.data['import-videos'];
  assert.equal(doc.Status, 'review');
  assert.match(doc.Entries[1].Reasons[0], /"Newcomer" has no player page/);
  assert.equal(w.data.players.length, 3, 'no player is created');
});

test('a channel accepted from the search publishes like any other', async () => {
  const w = world();
  w.channel.Found = { Matching: 20, Checked: 50, Samples: [{ VideoId: 'a', Title: 'b' }] };
  assert.equal((await run(w, [video()])).published, 1);
  assert.equal(w.data.tournaments.length, 2);
});

test('two players written as one name are split and held', async () => {
  const w = world();
  w.data.players.push({ _id: oid(), Name: 'Salt & Pepper' });
  await run(w, [video({
    description: '0:00 Alpha / Charlie (Luke/Ken) vs Bravo Kid (Terry)\n1:00 New & Other (Luke, Ken) vs Alpha (Ken)\n2:00 Salt & Pepper (Ken) vs Alpha (Luke)\n3:00 Alpha (Luke) vs Charlie (Ken) - Top 8 Tiebreaker',
  })]);
  const { Entries } = w.data['import-videos'][0];
  const [luke, , ken] = w.data.characters.map((c) => String(c._id));
  assert.deepEqual(Entries[0].Team1.map((p) => [p.Name, String(p.CharacterIds)]), [['Alpha', luke], ['Charlie', ken]]);
  assert.deepEqual(Entries.map((e) => e.Status), ['held', 'held', 'published', 'published']);
  assert.match(Entries[0].Reasons[0], /looks like two players/);
  assert.deepEqual(Entries[1].Team1.map((p) => p.Name), ['New', 'Other']);
  assert.equal(Entries[3].Team2[0].Name, 'Charlie');
});

test('running again changes nothing', async () => {
  const w = world();
  await run(w, [video()]);
  const counts = await run(w, [video()]);
  assert.equal(counts.published + counts.held, 0);
  assert.equal(w.data['tournament-matches'].length, 1);
});

test('a run that dies while saving is finished once by the next', async () => {
  const w = world();
  w.data.failInsert = 'tournament-matches';
  await assert.rejects(run(w, [video()]), /connection lost/);
  assert.equal(w.data['import-channels'][0].LastError, 'connection lost');
  await run(w, [video()]);
  assert.equal(w.data['tournament-matches'].length, 1);
  assert.equal(w.data.tournaments.length, 2);
  assert.equal(w.data['import-videos'][0].Status, 'review');
});

test('a bracket names hidden rounds and holds pairs that never met', async () => {
  const w = world();
  const bracket = await fetchBrackets({ tournament: 'tournament/x', event: null }, {
    token: 't', pauseMs: 0,
    fetchJson: async ({ query }) => (query.includes('events') ? { data: { tournament: { events: [{ slug: 'x/event/y' }] } } } : {
      data: { event: { sets: { pageInfo: { totalPages: 1 }, nodes: [
        ['Winners Round 1', 'Alpha', 'Bravo Kid'], ['Losers Final', 'Charlie', 'Alpha'],
      ].map(([fullRoundText, a, b], i) => ({ id: i, fullRoundText, completedAt: i + 1, slots: [a, b].map((name) => ({ entrant: { id: name, name } })) })) } } },
    }),
  });
  await run(w, [video({
    description: 'https://start.gg/tournament/x\n0:00 Alpha (Luke) vs. bravokid (Terry)\n10:00 Charlie (Ken) vs Bravo Kid (Terry)\n20:00 Losers Final',
  })], { fetchBrackets: async () => bracket });
  const { Entries } = w.data['import-videos'][0];
  assert.equal(Entries[0].Status, 'published');
  assert.equal(Entries[0].SecondaryNotes, 'Winners Round 1');
  assert.match(Entries[1].Reasons[0], /no match between these players/);
  assert.deepEqual([Entries[2].Team1[0].Name, Entries[2].Team2[0].Name], ['Charlie', 'Alpha']);
  assert.equal(Entries[2].Status, 'held', 'characters taken from other matches are only suggestions');
});

test('an approximate link to a similarly named player is not used', async () => {
  const w = world();
  const [t] = w.data.tournaments;
  Object.assign(t, { SyncStatus: 'synced', StartggSlug: 'tournament/y/event/sf6' });
  const [a, b] = ['Alph', 'Bravo Kid'].map((RawName, i) => ({ _id: oid(), TournamentId: t._id, RawName, PlayerId: w.data.players[i]._id, MatchMethod: 'fuzzy' }));
  w.data['tournament-entrants'].push(a, b);
  w.data['tournament-sets'].push({ _id: oid(), TournamentId: t._id, Entrant1Id: a._id, Entrant2Id: b._id });
  await run(w, [video({ description: 'start.gg/tournament/y/event/sf6\n0:00 Alph (Luke) vs Bravo Kid (Ken)\n1:00 Break\n2:00 End' })]);
  const [entry] = w.data['import-videos'][0].Entries;
  assert.equal(entry.Team1[0].PlayerId, null);
  assert.equal(entry.Status, 'held');
});

test('someone else with a player\'s name is held and needs a player chosen', async () => {
  const w = world();
  const [t] = w.data.tournaments;
  Object.assign(t, { SyncStatus: 'synced', StartggSlug: 'tournament/y/event/sf6' });
  const [a, b] = ['Alpha', 'Bravo Kid'].map((RawName, i) => ({ _id: oid(), TournamentId: t._id, RawName, StartggPlayerId: i + 1, MatchMethod: 'unmatched', PlayerId: null }));
  w.data['tournament-entrants'].push(a, b,
    { _id: oid(), TournamentId: oid(), StartggPlayerId: 1, NotPlayerId: w.data.players[0]._id, PlayerId: null });
  w.data['tournament-sets'].push({ _id: oid(), TournamentId: t._id, Entrant1Id: a._id, Entrant2Id: b._id });
  await run(w, [video({ description: 'start.gg/tournament/y/event/sf6\n0:00 Alpha (Luke) vs Bravo Kid (Ken)\n1:00 Break\n2:00 End' })]);
  const [entry] = w.data['import-videos'][0].Entries;
  assert.equal(entry.Status, 'held');
  assert.deepEqual([entry.Team1[0].Name, entry.Team1[0].PlayerId], ['', null]);
  assert.equal(String(entry.Team2[0].PlayerId), String(w.data.players[1]._id));
  assert.match(entry.Reasons[0], /different person/);
});

test('unknown tournaments wait, then go to review with a suggested name', async () => {
  const w = world();
  w.data.tournaments[0].Name = 'TNS Street Fighter 6 #2';
  assert.equal((await run(w, [video()])).waiting, 1);
  assert.equal(w.data['import-videos'].length, 0);
  await run(w, [video({ publishedAt: new Date(NOW - 11 * DAY) })]);
  const [doc] = w.data['import-videos'];
  assert.equal(doc.SuggestedTournament, 'TNS Street Fighter 6 #11');
  assert.ok(doc.Entries.every((e) => e.Status === 'held'));
  assert.equal(w.data['tournament-matches'].length, 0);
});

test('replay channels publish known players and hold new ones', async () => {
  const w = world();
  Object.assign(w.channel, { Kind: 'replays', GameId: w.game._id });
  const one = (name, c) => [{ name, characters: [c] }];
  const parsed = {
    a: { isMatchVideo: true, team1: one('alpha', 'Luke'), team2: one('Charlie', 'E.Honda') },
    b: { isMatchVideo: true, team1: one('alpha', 'Luke'), team2: one('Nobody', 'Ken') },
    c: { isMatchVideo: false, team1: [], team2: [] },
  };
  const videos = Object.keys(parsed).map((k) => video({ id: k, title: `${k} vs x`, description: '' }));
  let asked = 0;
  const parseTitles = async (list) => { asked += list.length; return list.map((i) => parsed[i.title[0]]); };
  const counts = await run(w, videos, { parseTitles });
  assert.deepEqual([counts.published, counts.held], [1, 1]);
  assert.equal(w.data.matches.length, 1);
  assert.equal(w.data.videos[0].Url, 'a');
  await run(w, videos, { parseTitles });
  assert.equal(asked, 3, 'no title is paid for twice');
});

test('a replay run that is stopped keeps the titles it has read', async () => {
  const w = world();
  Object.assign(w.channel, { Kind: 'replays', GameId: w.game._id });
  const videos = Array.from({ length: 25 }, (_, i) => video({ id: `r${i}`, title: 'Alpha (Luke) vs Charlie (Ken)', description: '' }));
  const player = (name, character) => [{ name, characters: [character] }];
  const read = (list) => list.map(() => ({ isMatchVideo: true, team1: player('Alpha', 'Luke'), team2: player('Charlie', 'Ken') }));
  let calls = 0;
  const stopped = async (list) => { if (++calls === 3) throw new Error('stopped'); return read(list); };
  await assert.rejects(run(w, videos, { parseTitles: stopped }), /stopped/);
  assert.equal(w.data.matches.length, 20);

  const asked = [];
  await run(w, videos, { parseTitles: async (list) => { asked.push(...list); return read(list); } });
  assert.equal(asked.length, 5);
  assert.equal(w.data.matches.length, 25);
});

test('a compilation on a replay channel becomes one match per timestamp', async () => {
  const w = world();
  Object.assign(w.channel, { Kind: 'replays', GameId: w.game._id });
  const list = (lines) => lines.join('\n');
  const videos = [
    // Character first, with a player named after a character.
    video({ id: 'swapped', title: 'Luke Gameplay: Top Ranked Matches', seconds: 600,
      description: list(['00:00 Luke (Alpha) vs Terry (bravokid)', '03:27 Ken (Charlie) vs Luke (Alpha)', '05:01 Luke (Ken) vs Ken (Charlie)']) }),
    video({ id: 'usual', title: 'Best of the week', seconds: 700,
      description: list(['0:00 Intro', '0:30 Alpha (Luke) vs Charlie (Ken)', '4:00 Charlie (Ken) vs Bravo Kid (Terry)']) }),
    video({ id: 'other', title: 'Stream highlights', description: 'Nothing listed' }),
    video({ id: 'short', title: 'Luke vs Ken', seconds: 20 }),
  ];
  const parseTitles = async () => assert.fail('no title needs the AI');
  const counts = await run(w, videos, { parseTitles });
  assert.deepEqual([counts.published, counts.held], [4, 1]);

  const { matches, players, characters } = w.data;
  const shown = (m) => [m.VideoUrl, m.StartTime, m.EndTime, ...[...m.Team1Players, ...m.Team2Players].map((p) =>
    `${players.find((x) => String(x._id) === String(p.Id)).Name}:${characters.find((x) => String(x._id) === String(p.CharacterIds[0])).Name}`)].join(' ');
  assert.deepEqual(matches.map(shown), [
    'swapped 0:00 3:27 Alpha:Luke Bravo Kid:Terry',
    'swapped 3:27 5:01 Charlie:Ken Alpha:Luke',
    'usual 0:30 4:00 Alpha:Luke Charlie:Ken',
    'usual 4:00 11:40 Charlie:Ken Bravo Kid:Terry',
  ]);
  const held = w.data['import-videos'][0].Entries[2];
  assert.deepEqual([held.Team1[0].Name, held.ClipStart, held.ClipEnd], ['Ken', '5:01', '10:00']);
  assert.deepEqual(w.data.videos.map((v) => v.Url), ['swapped', 'usual'], 'one video each');

  await run(w, videos, { parseTitles });
  assert.equal(matches.length, 4);
});

test('replay titles are read through their decoration', () => {
  const read = (title) => parseReplayTitle(title).flatMap((c) => [...c.team1, ...c.team2].map((p) => `${p.name}:${p.characters.join('+')}`)).join();
  assert.equal(read('SF6 ▰ LESHAR (#2 Ranked Luke) vs XIAOHAI (C.Viper) ▰ High Level'), 'LESHAR:Luke,XIAOHAI:C.Viper');
  assert.equal(read('🔥SF6 — BLAZ vs Craime🔥(Ryu vs Luke)🔥Best'), 'BLAZ:Ryu,Craime:Luke');
  assert.equal(read('Daigo vs Punk best moments'), '');
});

test('a montage is sure only when the channel is the player', () => {
  const w = world();
  const { buildPlayerFinder } = require('../site-channels/match');
  const shared = {
    games: w.data.games, players: buildPlayerFinder(w.data.players),
    charactersByGame: new Map([[String(w.game._id), w.data.characters]]),
  };
  const read = (title, channelTitle) => readMontage({ title, channelTitle, description: '' }, shared);
  assert.deepEqual(read('Top tier! SF6 Ken Montage', 'Alpha').reasons, []);
  const song = read('Charlie - A Ken SF6 Montage', 'Someone');
  assert.equal(song.players[0].name, 'Charlie');
  assert.match(song.reasons[0], /may not be the player/);
  assert.equal(read('Ken is fun (SF6 montage)', 'Someone').players[0].name, '');
  assert.equal(read('Tekken 7 Ken montage', 'Alpha'), null, 'a game not on the site');
});

test('montage channels publish sure montages', async () => {
  const w = world();
  w.channel.Kind = 'montages';
  const counts = await run(w, [
    video({ id: 'm1', title: 'SF6 Ken Montage', channelTitle: 'Alpha', seconds: 120 }),
    video({ id: 'm2', title: 'Why I quit SF6', channelTitle: 'Alpha', seconds: 120 }),
  ]);
  assert.deepEqual([counts.published, counts.held], [1, 0]);
  const [m] = w.data.montages;
  assert.deepEqual([m.VideoUrl, String(m.Players[0]), String(m.Characters[0])],
    ['m1', String(w.data.players[0]._id), String(w.data.characters[2]._id)]);
});

function discoveryFor(w, { search, uploads = {}, details = [] }) {
  const db = memoryDb(w.data);
  const asked = { searches: [], channels: [] };
  const importer = createImporter({ db, adminId: String(oid()), log: () => {}, now: () => NOW, services: { fetchBrackets: async () => [], nickname: () => null } });
  const discovery = createDiscovery({
    db, importer, skipChannels: ['UCscraped'], log: () => {}, now: () => NOW,
    services: {
      searchVideos: async (s) => { asked.searches.push(s.query); return search(s); },
      latestUploads: async (c) => { asked.channels.push(c); return uploads[c] || []; },
      videoDetails: async (ids) => details.filter((d) => ids.includes(d.id)),
    },
  });
  return { discovery, asked };
}
const replays = (n, channelTitle) => Array.from({ length: n }, (_, i) => video({
  id: `r${i}`, title: `SF6 ▰ P${i} (Ken) vs Q${i} (Luke) ▰`, description: '', channelTitle,
}));

test('the search suggests steady channels and holds good videos from others', async () => {
  const w = world();
  const loose = [
    video({ id: 'x1', channelId: 'UCone', title: 'SF6 Alpha (Ken) vs Charlie (Luke)', description: '' }),
    video({ id: 'x2', channelId: 'UCone', title: 'SF6 me (Ken) vs stranger (Luke)', description: '' }),
  ];
  const { discovery, asked } = discoveryFor(w, {
    search: ({ query }) => (/high level/.test(query)
      ? [{ id: 'r0', channelId: 'UCgood' }, { id: 's', channelId: 'UCscraped' }, ...loose] : []),
    uploads: { UCgood: replays(12, 'Good Replays'), UCone: replays(2, 'One') },
    details: loose,
  });
  const totals = await discovery.run();
  assert.deepEqual([totals.searches, totals.suggested, totals.held], [5, 1, 1]);
  assert.ok(!asked.channels.includes('UCscraped'));
  const found = w.data['import-channels'][1];
  assert.deepEqual([found.Name, found.Kind, found.Status, found.Enabled, found.Found.Matching], ['Good Replays', 'replays', 'suggested', false, 12]);
  assert.equal(String(found.GameId), String(w.game._id));
  const [held] = w.data['import-videos'];
  assert.deepEqual([held.VideoId, held.Status, held.ChannelYoutubeId, held.Entries[0].MatchId], ['x1', 'review', 'UCone', null]);
  assert.match(held.Entries[0].Reasons[0], /YouTube search/);
  assert.equal(w.data.matches.length + w.data.videos.length, 0, 'nothing goes live');

  asked.searches.length = 0;
  await discovery.run();
  assert.equal(asked.searches.length, 0, 'searches wait their turn');
});

test('running out of quota keeps what was found and retries that search', async () => {
  const w = world();
  let calls = 0;
  const { discovery } = discoveryFor(w, { search: () => { if (calls++) throw new Error('YouTube: quota exceeded'); return []; } });
  assert.equal((await discovery.run()).searches, 1);
  assert.equal(w.data['discovery-log'].filter((l) => /^search/.test(l._id)).length, 1);
});

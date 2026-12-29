// Works out who is playing in each clip and which tournament it belongs to, by
// checking the video against the brackets already in the database. No database
// access here: the caller passes the rows in.
//
// A clip is `sure` only when every player has exactly one player page and every
// character is one the game has. If the tournament has a bracket, the players
// must also have met in it. Anything else is held for an admin, with reasons.

const { looseKey, roundKey, withoutSponsor } = require('./parse');

const REASONS = {
  notInBracket: (name) => `"${name}" is not in this tournament's bracket`,
  newPlayer: (name) => `"${name}" has no player page yet`,
  sameName: (name) => `More than one entrant is called "${name}"`,
  sharedName: (name) => `More than one player page is called "${name}"`,
  otherPerson: (name) => `This "${name}" is a different person from the player page with that name`,
  neverMet: 'The bracket has no match between these players',
  noCharacter: (name) => `No character listed for "${name}"`,
  unknownCharacter: (character) => `"${character}" is not a known character`,
  twoPlayers: (name) => `"${name}" looks like two players sharing a side`,
  guessedCharacter: (name) => `Character for "${name}" is taken from their other matches in this video`,
  hiddenNames: 'The video hides the names here, and the bracket has more than one match for this round',
  noRound: 'The video hides the names here, and the bracket has no match for this round',
  noBracket: 'The video hides the names here, and this tournament has no bracket to look them up in',
};

// A bracket ready for lookups by name and by pair.
function buildBracket(tournament, entrants, sets) {
  const byName = new Map();
  const byId = new Map();
  for (const entrant of entrants) {
    byId.set(String(entrant._id), entrant);
    const key = teamKey(String(entrant.RawName || '').split(/\s+\/\s+/));
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(entrant);
  }
  const byPair = new Map();
  for (const set of sets) {
    const key = pairKey(set.Entrant1Id, set.Entrant2Id);
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(set);
  }
  return { tournament, byName, byId, byPair, sets };
}

const teamKey = (names) => names.map((n) => looseKey(withoutSponsor(n))).sort().join('+');
const pairKey = (a, b) => [String(a), String(b)].sort().join('-');

const entrantsNamed = (bracket, team) => bracket.byName.get(teamKey(team.map((p) => p.name))) || [];

// The sets two teams played, trying every entrant that shares a name.
function setsBetween(bracket, clip) {
  const found = [];
  for (const a of entrantsNamed(bracket, clip.team1)) {
    for (const b of entrantsNamed(bracket, clip.team2)) {
      const sets = a === b ? null : bracket.byPair.get(pairKey(a._id, b._id));
      if (sets) found.push({ a, b, sets });
    }
  }
  return found;
}

// The bracket in which the listed players really met. One shared pairing could
// be chance, so without a link in the description it takes at least two, and
// more than half of those listed.
function chooseBracket(brackets, clips, { linked = false } = {}) {
  const pairs = clips.filter((c) => !c.round);
  const scored = brackets
    .map((bracket) => ({ bracket, met: pairs.filter((c) => setsBetween(bracket, c).length).length }))
    .sort((x, y) => y.met - x.met);
  const [best, next] = scored;
  if (!best) return null;
  if (linked && scored.length === 1) return best.met || !pairs.length ? best.bracket : null;
  const enough = linked ? best.met >= 1 : best.met >= 2 && best.met / pairs.length > 0.5;
  return enough && (!next || next.met < best.met) ? best.bracket : null;
}

// Player pages by name. Short tags such as "A.K" and "AK" are often different
// people, so only longer ones may differ in spaces and punctuation. (The same
// rule as services/PlayerService.js.)
const MIN_LOOSE_LENGTH = 5;
// `separated` lists start.gg accounts known to be someone else with a page's name.
function buildPlayerFinder(players, separated = []) {
  const exact = new Map();
  const loose = new Map();
  const add = (map, key, player) => map.set(key, [...(map.get(key) || []), player]);
  for (const player of players) {
    add(exact, String(player.Name).trim().toLowerCase(), player);
    add(loose, looseKey(player.Name), player);
  }
  const byId = new Map(players.map((p) => [String(p._id), p]));
  const find = (name) => {
    const same = exact.get(String(name).trim().toLowerCase());
    if (same) return same;
    const key = looseKey(name);
    return (key.length >= MIN_LOOSE_LENGTH && loose.get(key)) || [];
  };
  const others = new Set(separated.map((s) => `${s.account}/${s.playerId}`));
  const isOther = (entrant, page) => !!(entrant && page && others.has(`${entrant.StartggPlayerId}/${page._id}`));
  return { find, byId: (id) => byId.get(String(id)) || null, isOther };
}

// Older imports linked entrants to players with merely similar names ("Drago" to
// "Dragoi"), so an approximate link only counts if the names agree after all.
function linkedPlayer(entrant, players) {
  const player = entrant && entrant.PlayerId && players.byId(entrant.PlayerId);
  if (!player) return null;
  const agrees = looseKey(player.Name) === looseKey(withoutSponsor(entrant.RawName));
  // By hand or by start.gg account it is that person, whatever tag they used.
  return agrees || ['manual', 'account'].includes(entrant.MatchMethod) ? player : null;
}

// Characters of one game, found by name, by part of a name ("Heihachi" for
// "Heihachi Mishima", "Salvatore Ganacci" for "Ganacci") or by a nickname the
// scraper already knows.
function buildCharacterFinder(characters, nickname = () => null) {
  const byKey = new Map(characters.map((c) => [looseKey(c.Name), c]));
  const words = (name) => String(name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return (name) => {
    const exact = byKey.get(looseKey(name));
    if (exact) return exact;
    const wanted = words(name);
    if (wanted.length) {
      const partial = characters.filter((c) => {
        const have = words(c.Name);
        return wanted.every((w) => have.includes(w));
      });
      if (partial.length === 1) return partial[0];
      if (partial.length > 1) return null;
      const within = characters.filter((c) => words(c.Name).length && words(c.Name).every((w) => wanted.includes(w)));
      if (within.length === 1) return within[0];
      if (within.length > 1) return null;
    }
    const id = nickname(name);
    return (id && characters.find((c) => String(c._id) === String(id))) || null;
  };
}

// The game whose roster covers most of the characters named in the video, or
// failing that the one game named in the title.
function guessGame(clips, charactersByGame, title = '', games = []) {
  const names = new Set(clips.flatMap((c) => [...c.team1, ...c.team2]).flatMap((p) => p.characters));
  const scored = [...charactersByGame].map(([gameId, characters]) => {
    const find = buildCharacterFinder(characters);
    return { gameId, hits: [...names].filter((n) => find(n)).length };
  }).sort((a, b) => b.hits - a.hits);
  const [best, next] = scored;
  if (best && best.hits > names.size / 2 && (!next || next.hits < best.hits)) return best.gameId;

  const text = looseKey(String(title).normalize('NFKD').replace(/\p{M}/gu, ''));
  const named = games.filter((g) => [g.Title, g.Abbreviation].some((n) => {
    const key = looseKey(n);
    return key.length >= 3 && text.includes(key);
  }));
  return named.length === 1 ? String(named[0]._id) : null;
}

// `bracket` is null for a tournament whose bracket was never imported.
function resolveClips(clips, bracket, findCharacter, players, isExtra = () => false) {
  const resolved = clips.map((clip) => (clip.round
    ? resolveRound(clip, bracket, players)
    : resolvePair(clip, bracket, findCharacter, players, isExtra)));
  fillCharacters(resolved);
  labelRounds(resolved);
  return resolved.map(({ sets, ...clip }) => ({ ...clip, sure: clip.reasons.length === 0 }));
}

// "Yoast / Dylnyan (Sett/Ekko)" is two people, unless someone really has that
// name. The clip is held either way, so an admin sees the split first.
function splitDuo(team, bracket, players, reasons) {
  if (team.length !== 1) return team;
  const [{ name, characters }] = team;
  const names = name.split(/\s+[/&]\s+/).filter(Boolean);
  if (names.length !== 2 || players.find(name).length || (bracket && entrantsNamed(bracket, team).length)) return team;
  reasons.push(REASONS.twoPlayers(name));
  return [
    { name: names[0], characters: characters.slice(0, 1) },
    { name: names[1], characters: characters.slice(1) },
  ];
}

function resolvePair(listed, bracket, findCharacter, players, isExtra) {
  const reasons = [];
  const clip = {
    ...listed,
    team1: splitDuo(listed.team1, bracket, players, reasons),
    team2: splitDuo(listed.team2, bracket, players, reasons),
  };
  const met = bracket ? setsBetween(bracket, clip) : [];
  // Two entrants with one name are told apart by who actually played whom.
  const only = met.length === 1 ? met[0] : null;

  const side = (team, entrant) => team.map((player) => {
    let page = null;
    let entered = null;
    // A duo enters under one name, so the bracket can't say who is who.
    if (bracket && team.length === 1) {
      const options = entrant ? [entrant] : entrantsNamed(bracket, team);
      if (options.length === 1) [entered] = options;
      page = linkedPlayer(entered, players);
      if (!options.length) reasons.push(REASONS.notInBracket(player.name));
      if (options.length > 1) reasons.push(REASONS.sameName(player.name));
    }
    if (!page) {
      const pages = players.find(player.name);
      if (pages.length === 1) [page] = pages;
      if (!pages.length) reasons.push(REASONS.newPlayer(player.name));
      if (pages.length > 1) reasons.push(REASONS.sharedName(player.name));
    }
    const isOther = players.isOther(entered, page);
    if (isOther) {
      page = null;
      reasons.push(REASONS.otherPerson(player.name));
    }
    const characters = player.characters.map((name, position) => {
      const character = findCharacter(name);
      if (!character && isExtra(name, position)) return null;
      if (!character) reasons.push(REASONS.unknownCharacter(name));
      return character;
    }).filter(Boolean);
    return {
      name: player.name,
      isOther,
      playerId: page ? page._id : null,
      characterIds: [...new Set(characters.map((c) => String(c._id)))],
      listed: characters.length > 0 || reasons.some((r) => player.characters.some((c) => r === REASONS.unknownCharacter(c))),
    };
  });

  const team1 = side(clip.team1, only && only.a);
  const team2 = side(clip.team2, only && only.b);
  if (bracket && !met.length && !reasons.length) reasons.push(REASONS.neverMet);
  return { ...clip, team1, team2, reasons, sets: only ? only.sets : [], round: null };
}

// "Losers Final": the bracket knows who played it.
function resolveRound(clip, bracket, players) {
  if (!bracket) return { ...clip, reasons: [REASONS.noBracket], sets: [] };
  const sets = bracket.sets
    .filter((s) => roundKey(s.RoundText) === clip.round && bracket.byId.has(String(s.Entrant1Id)) && bracket.byId.has(String(s.Entrant2Id)));
  const reasons = [];
  if (sets.length > 1) reasons.push(REASONS.hiddenNames);
  if (!sets.length) reasons.push(REASONS.noRound);

  const side = (field) => {
    if (sets.length !== 1) return [];
    const entrant = bracket.byId.get(String(sets[0][field]));
    const name = withoutSponsor(entrant.RawName);
    const pages = players.find(name);
    let page = linkedPlayer(entrant, players) || (pages.length === 1 ? pages[0] : null);
    const isOther = players.isOther(entrant, page);
    if (isOther) {
      page = null;
      reasons.push(REASONS.otherPerson(name));
    } else if (!page) reasons.push(pages.length ? REASONS.sharedName(name) : REASONS.newPlayer(name));
    return [{ name, isOther, playerId: page ? page._id : null, characterIds: [], listed: false }];
  };
  return { ...clip, team1: side('Entrant1Id'), team2: side('Entrant2Id'), reasons, sets: sets.length === 1 ? sets : [] };
}

// Where no character is listed, suggest the one this player used in the rest of
// the video. Players do switch, so it is only ever a suggestion.
function fillCharacters(clips) {
  const used = new Map();
  const each = (fn) => clips.forEach((clip) => [...clip.team1, ...clip.team2].forEach((p) => fn(p, clip)));
  each((p) => {
    if (!p.characterIds.length) return;
    const key = looseKey(p.name);
    if (!used.has(key)) used.set(key, new Map());
    used.get(key).set(p.characterIds.join(), p.characterIds);
  });
  each((p, clip) => {
    if (p.listed) return;
    const options = [...(used.get(looseKey(p.name)) || new Map()).values()];
    if (options.length === 1) {
      p.characterIds = options[0];
      clip.reasons.push(REASONS.guessedCharacter(p.name));
    } else {
      clip.reasons.push(REASONS.noCharacter(p.name));
    }
  });
  each((p) => { delete p.listed; });
}

// Name the round from the bracket. Players who met twice get theirs in the
// order played, and only if the video shows both meetings.
function labelRounds(clips) {
  const groups = new Map();
  for (const clip of clips) {
    clip.roundText = '';
    if (!clip.sets.length) continue;
    const key = clip.sets.map((s) => String(s._id)).join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(clip);
  }
  for (const group of groups.values()) {
    const { sets } = group[0];
    const timed = sets.every((s) => s.CompletedAt);
    if (sets.length !== group.length || (sets.length > 1 && !timed)) continue;
    const ordered = [...sets].sort((a, b) => new Date(a.CompletedAt) - new Date(b.CompletedAt));
    group.sort((a, b) => a.seconds - b.seconds)
      .forEach((clip, i) => { clip.roundText = ordered[i].RoundText || ''; });
  }
}

module.exports = { buildBracket, buildPlayerFinder, buildCharacterFinder, chooseBracket, guessGame, resolveClips };

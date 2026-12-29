// Reads who and what a montage shows from its title. No database or network.
//
// Titles are mostly jokes and song names, some of which are also player names
// ("Ignite - A Lucy Montage"). So a montage is only `sure` (no reasons) when the
// channel itself is named after one known player and the title names a character.

const { looseKey } = require('./parse');

const MIN_SECONDS = 45;
const MAX_SECONDS = 20 * 60;
const NOISE = new Set(('montage montages the a an of my by with and in on for ft feat vs official video best top clips clip combo combos '
  + 'highlight highlights ranked online gameplay season part vol volume ep episode hd 4k new high level pro master legend rank').split(' '));

const plain = (text) => String(text || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const words = (text) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const isMontage = (video) => /\bmontages?\b|モンタージュ/i.test(video.title)
  && video.seconds >= MIN_SECONDS && video.seconds <= MAX_SECONDS;

// Where a run of words starts in a longer one, or -1.
function indexOfRun(all, run) {
  if (!run.length) return -1;
  return all.findIndex((_, i) => run.every((w, j) => all[i + j] === w));
}

// Games named in the text. "Tekken 8" is matched as whole words, so "T8" isn't
// found inside another word; two-letter abbreviations are too common to use.
function gamesNamed(text, games) {
  const all = words(text);
  const joined = looseKey(plain(text));
  return games.filter((g) => {
    const title = looseKey(plain(g.Title));
    const short = plain(g.Abbreviation);
    return (title.length >= 5 && joined.includes(title))
      || ((short.length >= 3 || /\d/.test(short)) && indexOfRun(all, words(short)) >= 0);
  });
}

function readMontage(video, { games, charactersByGame, players, gameId = null }) {
  const inTitle = gamesNamed(video.title, games);
  const named = inTitle.length ? inTitle : gamesNamed(video.description, games);
  if (inTitle.length && gameId && !inTitle.some((g) => String(g._id) === gameId)) return null;
  if (!gameId && named.length !== 1) return null;
  const game = games.find((g) => String(g._id) === (gameId || String(named[0]._id)));
  if (!game) return null;

  let left = words(video.title.replace(/#[\p{L}\p{N}_]+/gu, ' '));
  const take = (run) => {
    const at = indexOfRun(left, run);
    // A gap stays behind, so words on either side aren't read as one name.
    if (at >= 0) left.splice(at, run.length, '');
    return at >= 0;
  };
  while (take(words(game.Title)) || take(words(game.Abbreviation)));

  // Longest first, so "Avatar Aang" isn't also read as "Aang".
  const characters = [...(charactersByGame.get(String(game._id)) || [])]
    .sort((a, b) => b.Name.length - a.Name.length)
    .filter((c) => take(words(c.Name)));

  const reasons = [];
  const owner = String(video.channelTitle || '').trim();
  const name = left.filter((w) => w && !NOISE.has(w) && !/^\d+$/.test(w)).join(' ');
  let pages = players.find(owner);
  if (pages.length) {
    if (pages[0].Name.trim().toLowerCase() !== owner.toLowerCase()) reasons.push(`The channel is called "${owner}", which may be a different player`);
  } else {
    pages = name ? players.find(name) : [];
    reasons.push(pages.length ? `"${pages[0].Name}" is in the title, but may not be the player shown` : 'No known player is named');
  }
  if (pages.length > 1) reasons.push(`More than one player page is called "${pages[0].Name}"`);
  if (!characters.length) reasons.push('No character is named in the title');

  const player = pages.length === 1 ? pages[0] : null;
  return {
    gameId: String(game._id),
    // Without a known player the name is left for the admin to fill in.
    players: [{ name: pages.length ? pages[0].Name : '', playerId: player && player._id }],
    characterIds: characters.map((c) => String(c._id)),
    reasons,
  };
}

module.exports = { isMontage, readMontage, gamesNamed };

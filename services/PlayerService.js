var Player = require("../models/players");

let newlyAddedPlayers = [];

function getAndClearNewPlayers() {
  const list = [...newlyAddedPlayers];
  newlyAddedPlayers = [];
  return list;
}

// Keywords that indicate a video title fragment, not a player name
const BLOCKED_KEYWORDS = [
  'ranked', 'combo', 'strategy', 'amazing', 'evo japan',
  'hype', 'aggression', 'pro battle', 'fight was', 'match was',
  'all characters', 'tekken 8', 'gg strive', 'gg striv',
  'guilty gear', 'street fighter', 'granblue', 'best match',
  'full match', 'epic match', 'insane match'
];

function isValidPlayerName(name) {
  if (!name || typeof name !== 'string') return false;
  const trimmed = name.trim();

  // Must have substance
  if (trimmed.length < 2 || trimmed.length > 40) return false;

  // Hashtag titles like "#1 ranked X"
  if (trimmed.startsWith('#')) return false;

  // Colons/brackets appear in titles; periods are valid in tags (e.g. "kei.b", "mr. clutch")
  if (/[:\[\]]/.test(trimmed)) return false;

  // Emoji and Unicode replacement characters (from bad parsing)
  if (/[\uFFFD]/.test(trimmed)) return false;
  if (/\p{Extended_Pictographic}/u.test(trimmed)) return false;

  // Too many words — player tags are short (allow up to 4 tokens)
  if (trimmed.split(/\s+/).length > 4) return false;

  // Video title keywords — match whole words/phrases only so tags like "khyper"
  // are not rejected because they contain "hype" as a substring.
  const lower = trimmed.toLowerCase();
  for (const kw of BLOCKED_KEYWORDS) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('\\b' + escaped + '\\b').test(lower)) return false;
  }

  return true;
}

// Known FGC region/country codes that appear as trailing suffixes on player names
const REGION_CODES = new Set([
  'us', 'uk', 'mx', 'jp', 'kr', 'br', 'eu', 'na', 'ca', 'au',
  'fr', 'de', 'es', 'it', 'tr', 'tk', 'cn', 'ru', 'pl', 'nl',
  'se', 'no', 'pe', 'ar', 'cl', 'co', 'za', 'nz', 'be', 'ch',
  'at', 'pt', 'gr', 'hu', 'ro', 'ph', 'sg', 'my', 'th', 'id',
  'tw', 'hk', 'vn', 'in', 'ng', 'gh', 'ke', 'eg', 'ma'
]);

// In-flight cache: prevents concurrent duplicate lookups from all calling addPlayer
const inFlight = new Map();

// Titles spell tags loosely ("Ending Walker" for "endingwalker"), which used to
// create a second profile for the same player. Compare letters and digits only.
// Short tags ("A.K" and "AK") are often different people, so those must match exactly.
const MIN_LOOSE_LENGTH = 5;

function looseKey(name) {
  return String(name || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

let looseIndex = null; // promise of a Map: loose name -> player ids

function loadLooseIndex() {
  if (!looseIndex) {
    looseIndex = Player.find({}, 'Name').lean().exec().then((players) => {
      const index = new Map();
      for (const p of players) {
        const key = looseKey(p.Name);
        if (key.length < MIN_LOOSE_LENGTH) continue;
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(p._id);
      }
      return index;
    });
    looseIndex.catch(() => { looseIndex = null; });
  }
  return looseIndex;
}

// Only when exactly one player fits; with two or more, don't guess.
async function findLoosely(name) {
  const key = looseKey(name);
  if (key.length < MIN_LOOSE_LENGTH) return null;
  const ids = (await loadLooseIndex()).get(key) || [];
  return ids.length === 1 ? ids[0] : null;
}

function getPlayerIdByName(name) {
  // Strip team/org prefix: "IBSG | Rookies" → "Rookies"
  if (typeof name === 'string' && name.includes('|')) {
    name = name.split('|').pop().trim();
  }

  // Strip trailing region code: "masoma mx" → "masoma", "inkognito tk" → "inkognito"
  if (typeof name === 'string') {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2 && REGION_CODES.has(parts[parts.length - 1].toLowerCase())) {
      name = parts.slice(0, -1).join(' ').trim();
    }
  }

  if (!isValidPlayerName(name)) {
    console.log(`[PlayerService] Rejected invalid player name: "${name}"`);
    return Promise.resolve(null);
  }

  const key = name.trim().toLowerCase();

  // If a lookup is already running for this name, reuse its promise
  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const promise = new Promise((resolve, reject) => {
    Player.find({'Name': name}, 'Name', function (error, player) {
      if (error) { console.error(error); return reject(error); }

      if (player.length > 0) {
        return resolve(player[0]._id);
      }

      findLoosely(name).then((id) => id || addPlayer(name)).then(resolve).catch(reject);

    }).collation({'locale': 'en', 'strength': 2});
  });

  inFlight.set(key, promise);
  // Callers handle a failure on `promise` itself. The empty catch only stops this
  // side chain from crashing the whole run as an unhandled rejection.
  promise.catch(() => {}).finally(() => inFlight.delete(key));

  return promise;
}

function addPlayer(playerName){
  return new Promise((resolve,reject) => {
    var formattedName = playerName.replace(/ /g, '').replace('-','').replace('_','');
    var randomNumber = Math.floor(1000 + Math.random() * 9000);

    var slug  = `${formattedName.toLowerCase()}-${randomNumber}`;

    var new_player = new Player({
      Name: playerName,
      Slug: slug
    })

    new_player.save(function (error, player) {
        if (error) {
          console.log(error)
          reject(error);
          return;
        }
        if (!player) {
          reject(new Error('Failed to save player: player object is undefined'));
          return;
        }
        newlyAddedPlayers.push(playerName);
        // Later spellings in this same run should find the new player.
        const key = looseKey(playerName);
        if (looseIndex && key.length >= MIN_LOOSE_LENGTH) {
          looseIndex.then((index) => index.set(key, [...(index.get(key) || []), player._id])).catch(() => {});
        }
        resolve(player._id)

    })
  });
}

module.exports = { getPlayerIdByName, addPlayer, getAndClearNewPlayers };

// Finds the tournament a video belongs to: by its start.gg link, then by the
// bracket the listed players met in, then by name. Database access goes through
// the `loadBracket` the caller passes in.

const { startggSlugs } = require('./parse');
const { chooseBracket } = require('./match');

const DAY = 24 * 60 * 60 * 1000;
// Videos go up during the event or in the weeks after it.
const DAYS_BEFORE = 21;
const DAYS_AFTER = 2;

const words = (text) => String(text || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .match(/#?[\p{L}\p{N}]+/gu) || [];
const NUMBERED = /^(.*?)\s*#(\d+)\s*$/;

function heldAround(tournament, publishedAt) {
  if (!tournament.EventDate) return false;
  const start = new Date(tournament.EventDate).getTime();
  const end = Math.max(start, new Date(tournament.EndDate || start).getTime());
  const published = new Date(publishedAt).getTime();
  return published >= start - DAYS_AFTER * DAY && published <= end + DAYS_BEFORE * DAY;
}

const hasBracket = (t) => ['synced', 'liquipedia-synced'].includes(t.SyncStatus);

async function findTournament({ video, clips, gameId, tournaments, loadBracket }) {
  const slugs = startggSlugs(video.description);
  const slugOf = (t) => String(t.StartggSlug || '').toLowerCase();
  const sameGame = (t) => !gameId || String(t.GameId) === String(gameId);
  const brackets = (list) => Promise.all(list.filter(hasBracket).map(loadBracket));

  let linked = tournaments.filter((t) => slugs.some((s) => s.event && slugOf(t) === s.event));
  if (!linked.length) {
    linked = tournaments.filter((t) => sameGame(t) && slugs.some((s) => slugOf(t).startsWith(`${s.tournament}/`)));
  }
  const byLink = chooseBracket(await brackets(linked), clips, { linked: true });
  if (byLink) return { tournament: byLink.tournament, bracket: byLink };
  if (!gameId) return null;

  const nearby = tournaments.filter((t) => sameGame(t) && heldAround(t, video.publishedAt));
  const byPlayers = chooseBracket(await brackets(nearby), clips);
  if (byPlayers) return { tournament: byPlayers.tournament, bracket: byPlayers };

  // By name only where there is no bracket: with one, the players would have
  // been found in it.
  const byName = chooseByName(video, nearby.filter((t) => !hasBracket(t)));
  return byName ? { tournament: byName, bracket: null } : null;
}

// "TEKKEN 8 #132 TOURNEY" on Tampa Never Sleeps is "TNS Tekken 8 #132": the
// number has to match, and the organiser's name has to appear somewhere.
function chooseByName(video, tournaments) {
  const title = new Set(words(video.title));
  const anywhere = new Set(words(`${video.title} ${video.channelTitle} ${video.description}`));
  const fits = tournaments.map((t) => {
    const name = words(t.Name);
    const number = name.find((w) => /^#\d+$/.test(w));
    if (number) {
      if (!title.has(number) || !anywhere.has(name[0])) return null;
      // "#99 Reload" is a different event from "#99".
      const extra = name.slice(name.indexOf(number) + 1);
      return extra.every((w) => title.has(w)) ? { t, score: extra.length + 1 } : null;
    }
    return name.length > 1 && name.every((w) => title.has(w)) ? { t, score: name.length } : null;
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  if (!fits.length || (fits[1] && fits[1].score === fits[0].score)) return null;
  return fits[0].t;
}

// The next edition of a weekly that is already in the database, copied from the
// one before it. Null unless the title carries a number just above a known one.
// Series that come in through the weekly Liquipedia import are left to it.
function nextInSeries({ video, gameId, tournaments }) {
  const number = Number((String(video.title).match(/#(\d+)\b/) || [])[1]);
  if (!number || !gameId || /\breload\b/i.test(video.title)) return null;
  const anywhere = new Set(words(`${video.title} ${video.channelTitle} ${video.description}`));
  const series = new Map();
  for (const t of tournaments) {
    const match = String(t.GameId) === String(gameId) && String(t.Name).match(NUMBERED);
    if (!match || !anywhere.has(words(match[1])[0])) continue;
    if (!series.has(match[1])) series.set(match[1], []);
    series.get(match[1]).push({ t, number: Number(match[2]) });
  }
  const options = [...series].map(([name, editions]) => {
    if (editions.some((e) => e.number === number)) return null;
    const last = editions.filter((e) => e.number < number).sort((a, b) => b.number - a.number)[0];
    if (!last || number - last.number > 4 || last.t.LiquipediaUrl) return null;
    return new Date(video.publishedAt) - new Date(last.t.EventDate) < 45 * DAY ? { name, last: last.t } : null;
  }).filter(Boolean);
  if (options.length !== 1) return null;

  const [{ name, last }] = options;
  const EventDate = eventDate(video);
  return {
    Name: `${name} #${number}`,
    Games: [last.GameId],
    GameId: last.GameId,
    EventDate,
    EndDate: EventDate,
    Location: last.Location,
    Tier: last.Tier,
    Series: last.Series,
    LogoUrl: last.LogoUrl,
    IsFinished: true,
  };
}

// Organisers often put the date in the description. Otherwise weeklies go up
// the day after they are played.
function eventDate(video) {
  const published = new Date(video.publishedAt);
  const written = String(video.description).match(/^\s*(\d{1,2})\/(\d{1,2})\/(20\d{2})\s*$/m);
  if (written) {
    const date = new Date(Date.UTC(Number(written[3]), Number(written[1]) - 1, Number(written[2])));
    if (Math.abs(published - date) < DAYS_BEFORE * DAY) return date;
  }
  return new Date(Date.UTC(published.getUTCFullYear(), published.getUTCMonth(), published.getUTCDate() - 1));
}

// A name for the first edition of a series, in the style of the organiser's other
// weeklies: "ParagOnline 2XKO #58". Empty if the title gives nothing to go on.
function suggestName({ video, gameId, tournaments, games }) {
  const number = (String(video.title).match(/#(\d+)\b/) || [])[1];
  const game = games.find((g) => String(g._id) === String(gameId));
  if (!number || !game) return '';
  const anywhere = new Set(words(`${video.title} ${video.channelTitle}`));
  const uses = new Map();
  for (const t of tournaments) {
    const brand = NUMBERED.test(t.Name) && t.Name.split(/\s+/)[0];
    if (brand && anywhere.has(brand.toLowerCase())) uses.set(brand, (uses.get(brand) || 0) + 1);
  }
  const [brand] = [...uses].sort((a, b) => b[1] - a[1])[0] || [];
  return brand ? `${brand} ${game.Title} #${number}` : '';
}

module.exports = { findTournament, nextInSeries, suggestName };

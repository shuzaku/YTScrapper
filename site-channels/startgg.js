// Reads a bracket straight from start.gg for tournaments whose bracket isn't in
// the database. It is only used to check players and name rounds, never saved.
// Without STARTGG_API_TOKEN this step is skipped.

const { buildBracket } = require('./match');

const QUERY = `query Sets($slug: String, $page: Int) {
  event(slug: $slug) {
    sets(page: $page, perPage: 40, filters: { hideEmpty: true }) {
      pageInfo { totalPages }
      nodes { id fullRoundText completedAt slots { entrant { id name participants { player { id } } } } }
    }
  }
}`;
const EVENTS = `query Events($slug: String) {
  tournament(slug: $slug) { events { slug } }
}`;
// Weeklies have one or two events. A major's link doesn't say which game it is.
const MAX_EVENTS = 4;
const MAX_PAGES = 40;
const PAUSE_MS = 800; // start.gg allows 80 requests a minute

// `link` is one entry from startggSlugs. Returns a bracket for each event it covers.
async function fetchBrackets(link, { token = process.env.STARTGG_API_TOKEN, fetchJson = post, pauseMs = PAUSE_MS } = {}) {
  if (!token || !link) return [];
  let slugs = [link.event];
  if (!link.event) {
    const { tournament } = await ask({ query: EVENTS, variables: { slug: link.tournament } }, token, fetchJson);
    slugs = ((tournament && tournament.events) || []).map((e) => e.slug);
    if (slugs.length > MAX_EVENTS) return [];
  }
  const brackets = [];
  for (const slug of slugs) brackets.push(await fetchEvent(slug, { token, fetchJson, pauseMs }));
  return brackets.filter(Boolean);
}

async function ask(body, token, fetchJson) {
  const { data, errors, message } = await fetchJson(body, token);
  if (errors || message) throw new Error(`start.gg: ${message || errors[0].message}`);
  return data || {};
}

async function fetchEvent(slug, { token, fetchJson, pauseMs }) {
  const nodes = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { event } = await ask({ query: QUERY, variables: { slug, page } }, token, fetchJson);
    if (!event || !event.sets) return null;
    pages = event.sets.pageInfo.totalPages;
    // Half a bracket would make real matches look as if they never happened.
    if (pages > MAX_PAGES) return null;
    nodes.push(...event.sets.nodes);
    if (page < pages) await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }

  const entrants = new Map();
  const sets = [];
  for (const node of nodes) {
    const [a, b] = node.slots.map((slot) => slot.entrant);
    if (!a || !b) continue;
    for (const e of [a, b]) {
      const people = e.participants || [];
      const account = people.length === 1 && people[0].player ? people[0].player.id : null;
      entrants.set(e.id, { _id: e.id, RawName: e.name, StartggPlayerId: account });
    }
    sets.push({
      _id: node.id,
      Entrant1Id: a.id,
      Entrant2Id: b.id,
      RoundText: node.fullRoundText,
      CompletedAt: node.completedAt ? new Date(node.completedAt * 1000) : null,
    });
  }
  return sets.length ? buildBracket(null, [...entrants.values()], sets) : null;
}

async function post(body, token) {
  const response = await fetch('https://api.start.gg/gql/alpha', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`start.gg answered ${response.status}`);
  return response.json();
}

module.exports = { fetchBrackets };

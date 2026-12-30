// Turns a tournament video's description into a list of clips. No database or
// network here, so it can be tested on plain text.
//
//   0:00 Elryonsof (Luke) vs Duozza (Terry)     -> players and characters
//   1:18:31 Losers Quarters A                   -> a round, names hidden

const STAMP = /^[^\p{L}\p{N}]*((?:\d{1,2}:)?\d{1,2}:\d{2})(?![\d:]|\s*[ap]m\b)[\s\-–—:|.)\]]*(.*)$/iu;
const VERSUS = /\s+(?:vs?\.?|versus)\s+/i;
const MIN_STAMPS = 3; // fewer than this is not a match list

// Letters and digits only, so "E.Honda" finds "E. Honda".
function looseKey(text) {
  const plain = String(text || '').normalize('NFKC').toLowerCase().trim();
  return plain.replace(/[^\p{L}\p{N}]/gu, '') || plain;
}

function toSeconds(stamp) {
  return String(stamp).split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

function toStamp(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(seconds % 60)}` : `${m}:${pad(seconds % 60)}`;
}

// "TSM | Punk" -> "Punk"
const withoutSponsor = (name) => String(name || '').split(/[|｜]/).pop().trim();

const splitCharacters = (text) => text.split(/[,/&+]/).map((c) => c.trim()).filter(Boolean);

function parsePlayer(text) {
  // The closing bracket is sometimes missing: "Kaneandtrench (Yoshimitsu".
  const match = text.trim().replace(/\s+[-–—]\s+(?:top \d+ )?tie-?break(?:er)?$/i, '').match(/^(.+?)\s*[([]([^()[\]]+)[)\]]?\s*$/);
  if (!match) return { name: withoutSponsor(text), characters: [] };
  return {
    name: withoutSponsor(match[1]),
    characters: splitCharacters(match[2]),
    inBrackets: match[2].trim(),
  };
}

// Tag partners are written "Toshi // Haru (Jinx / Thresh)": the first character
// belongs to the first player and the rest to the second.
function parseTeam(text) {
  const players = text.split(/\s*\/\/\s*/).map(parsePlayer).filter((p) => p.name);
  if (players.length !== 2) return players;
  const [first, ...rest] = players.flatMap((p) => p.characters);
  return [
    { name: players[0].name, characters: first ? [first] : [] },
    { name: players[1].name, characters: rest },
  ];
}

function parsePair(text) {
  const sides = text.split(VERSUS);
  if (sides.length !== 2) return null;
  const [team1, team2] = sides.map(parseTeam);
  return team1.length && team2.length ? { team1, team2 } : null;
}

// One key per round however it is spelled: "Losers Semis", "Losers Semifinal"
// and start.gg's "Losers Semi-Final" are all "losers-semi".
function roundKey(text) {
  const t = String(text || '').toLowerCase().replace(/[-_]/g, '').replace(/\s+/g, ' ').trim();
  if (/\bgrand ?finals?\b/.test(t)) return /reset/.test(t) ? 'grand-reset' : 'grand';
  const side = /\blosers?\b/.test(t) ? 'losers' : /\bwinners?\b/.test(t) ? 'winners' : null;
  if (!side) return null;
  if (/\bquarter/.test(t)) return `${side}-quarter`;
  if (/\bsemi/.test(t)) return `${side}-semi`;
  if (/\bfinals?\b/.test(t)) return `${side}-final`;
  const round = t.match(/\b(?:round|r) ?(\d+)\b/);
  return round ? `${side}-round-${round[1]}` : null;
}

// The matches of a replay compilation, or [] if the video isn't one. Some
// channels write "Ed (Sasamo)", character first. Which way round a video is
// written is decided by where most of the names `isCharacter` knows are.
function parseCompilation({ description, seconds }, isCharacter) {
  const clips = parseDescription(description).filter((c) => !c.round);
  if (clips.length < 2) return [];
  const players = clips.flatMap((c) => [...c.team1, ...c.team2]);
  const outside = players.filter((p) => isCharacter(p.name)).length;
  const inside = players.filter((p) => p.characters.some(isCharacter)).length;
  const swap = (team) => team.map((p) => (p.characters.length
    ? { name: withoutSponsor(p.inBrackets), characters: splitCharacters(p.name) }
    : p));
  const tidy = (team) => (outside > inside ? swap(team) : team).map(({ name, characters }) => ({ name, characters }));
  return clips.map((clip) => ({
    ...clip,
    // The site's player needs an end for every clip.
    clipEnd: clip.clipEnd || toStamp(seconds),
    team1: tidy(clip.team1),
    team2: tidy(clip.team2),
  }));
}

// Every timestamp ends the clip before it, including "Intro" and "Break".
function parseDescription(description) {
  const stamps = [];
  for (const line of String(description || '').split(/\r?\n/)) {
    const match = line.match(STAMP);
    if (!match) continue;
    const seconds = toSeconds(match[1]);
    // A schedule or a typo further down would run backwards.
    if (stamps.length && seconds <= stamps[stamps.length - 1].seconds) continue;
    stamps.push({ seconds, text: match[2].trim() });
  }
  if (stamps.length < MIN_STAMPS) return [];

  return stamps.map(({ seconds, text }, i) => {
    const pair = parsePair(text);
    const key = pair ? null : roundKey(text);
    if (!pair && !key) return null;
    return {
      seconds,
      clipStart: toStamp(seconds),
      clipEnd: i + 1 < stamps.length ? toStamp(stamps[i + 1].seconds) : '',
      text,
      ...(pair || { round: key, team1: [], team2: [] }),
    };
  }).filter(Boolean);
}

// "Evo 2026: Plup vs Stango | Rivals of Aether II | Winners Final"
function parseTitle(title) {
  const part = String(title || '').split(/\s*[|｜]\s*|:\s+|\s+-\s+/).find((p) => VERSUS.test(p));
  const pair = part && parsePair(part);
  return pair ? [{ seconds: 0, clipStart: '', clipEnd: '', text: part, ...pair }] : [];
}

// Replay channels decorate their titles in every way:
//   "SF6 ▰ LESHAR (#2 Ranked Luke) vs XIAOHAI (C.Viper) ▰ High Level Gameplay"
//   "🔥SF6 — BLAZ vs Craime🔥(Ryu vs Luke)🔥The World's Best"
// Good enough to recognise a replay and look its players up; channels that are
// added have their titles read by the AI parser instead.
function parseReplayTitle(title) {
  const text = String(title || '');
  const name = (part) => withoutSponsor(part.split(/[^\p{L}\p{N}\p{M}\s._'|｜!?&*$+-]+|\s[-–—]\s/u).filter((p) => p.trim()).pop() || '');
  const characters = (part) => part.replace(/#?\d*\s*\branked?\b/gi, '').split(/[,/&+]/).map((c) => c.trim()).filter(Boolean);

  let sides = null;
  const together = text.match(/^(.+?)\s+vs?\.?\s+([^([]+)[([]([^()[\]]+?)\s+vs?\.?\s+([^()[\]]+)[)\]]/i);
  if (together) {
    const right = together[2].split(/[^\p{L}\p{N}\p{M}\s._'|-]+/u)[0];
    sides = [[name(together[1]), together[3]], [withoutSponsor(right), together[4]]];
  } else {
    const halves = text.split(VERSUS);
    if (halves.length !== 2) return [];
    const left = halves[0].match(/^(.*?)[([]([^()[\]]+)[)\]][^()[\]]*$/);
    const right = halves[1].match(/^([^()[\]]+)[([]([^()[\]]+)[)\]]/);
    if (!left || !right) return [];
    sides = [[name(left[1]), left[2]], [name(right[1]), right[2]]];
  }
  const [team1, team2] = sides.map(([who, played]) => [{ name: who, characters: characters(played) }]);
  if ([...team1, ...team2].some((p) => !p.name || !p.characters.length)) return [];
  return [{ seconds: 0, clipStart: '', clipEnd: '', text, team1, team2 }];
}

function parseVideo({ title, description }) {
  const clips = parseDescription(description);
  return clips.length ? clips : parseTitle(title);
}

function startggSlugs(description) {
  const links = String(description || '').matchAll(/start\.gg\/(tournament\/[\w-]+)(\/event\/[\w-]+)?/gi);
  return [...links].map((m) => ({ tournament: m[1].toLowerCase(), event: m[2] ? (m[1] + m[2]).toLowerCase() : null }));
}

// "Top 8" for a video that shows only the top 8, nothing for mixed pools.
function stageNote(title) {
  const top = String(title || '').match(/\btop\s*(\d+)\b/i);
  return top && !/\bpools?\b/i.test(title) ? `Top ${top[1]}` : '';
}

module.exports = { parseVideo, parseDescription, parseCompilation, parseTitle, parseReplayTitle, startggSlugs, roundKey, looseKey, stageNote, withoutSponsor };

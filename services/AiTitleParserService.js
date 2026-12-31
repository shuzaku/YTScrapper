// Generic AI-powered title parser (Anthropic Claude).
//
// Given a YouTube video title (and optional description) plus a list of valid
// character names for a game, uses Claude with JSON-schema structured outputs:
//
//   {
//     isMatchVideo: boolean,
//     team1: [ { name: string, characters: string[] }, ... ],
//     team2: [ { name: string, characters: string[] }, ... ]
//   }
//
// Environment variables:
//   ANTHROPIC_API_KEY       (required)
//   ANTHROPIC_MODEL         (optional, defaults to claude-haiku-4-5)
//   AI_PARSER_CONCURRENCY   (optional, defaults to 1)
//   AI_REQUEST_DELAY_MS     (optional, defaults to 1000)

const https = require('https');
require('dotenv').config();

const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5';
const DEFAULT_CONCURRENCY = parseInt(process.env.AI_PARSER_CONCURRENCY || '1', 10);
const REQUEST_DELAY_MS = parseInt(process.env.AI_REQUEST_DELAY_MS || '1000', 10);
const ANTHROPIC_VERSION = '2023-06-01';
const MAX_RETRIES = 5;
const MAX_OUTAGE_RETRIES = 2; // fewer, so an outage can't use up the run's 60 minutes

const titleCache = new Map();

const RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['isMatchVideo', 'team1', 'team2'],
  properties: {
    isMatchVideo: {
      type: 'boolean',
      description: 'True if this video shows a 1v1 or team match between two named players/teams.'
    },
    team1: {
      type: 'array',
      description: 'Players on the left side of the matchup (or empty if not a match).',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'characters'],
        properties: {
          name: { type: 'string' },
          characters: {
            type: 'array',
            items: { type: 'string' }
          }
        }
      }
    },
    team2: {
      type: 'array',
      description: 'Players on the right side of the matchup (or empty if not a match).',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'characters'],
        properties: {
          name: { type: 'string' },
          characters: {
            type: 'array',
            items: { type: 'string' }
          }
        }
      }
    }
  }
};

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function buildSystemPrompt() {
  return [
    'You extract fighting-game match metadata from YouTube video titles.',
    'Output ONLY data that matches the provided JSON schema.',
    '',
    'Rules:',
    '- "team1" is the left side of the "vs", "team2" is the right side.',
    '- A team can have one or more players (tag matches, 2v2, etc.). Most matches are 1v1.',
    '- Player names: strip sponsor/team prefixes like "TSM | Punk" → "Punk". Strip trailing region/country codes like "masoma mx" → "masoma". Strip flag emojis.',
    '- Characters: pick from the provided canonical character list for this game whenever possible. If a player uses multiple characters (e.g. 2XKO duos like "Ahri & Yasuo"), include each one separately.',
    '- If the title is NOT a player-vs-player match (e.g. tutorial, combo video, tier list, montage of many matches), set isMatchVideo=false and return empty team1/team2 arrays.',
    '- Never invent player names or characters that are not in the title or description.'
  ].join('\n');
}

function buildUserPrompt({ title, description, characterNames, channelHint }) {
  const lines = [];
  lines.push(`Game characters (canonical names): ${characterNames.join(', ')}`);
  if (channelHint) {
    lines.push('');
    lines.push(`Channel-specific hint: ${channelHint}`);
  }
  lines.push('');
  lines.push(`Title: ${title}`);
  if (description && description.trim().length > 0) {
    // Cut between whole characters: half an emoji makes the request unreadable.
    const characters = Array.from(description);
    const truncated = characters.length > 600 ? characters.slice(0, 600).join('') + '…' : description;
    lines.push('');
    lines.push('Description (first 600 chars):');
    lines.push(truncated);
  }
  return lines.join('\n');
}

function callAnthropicOnce(systemPrompt, userPrompt) {
  return new Promise((resolve, reject) => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return reject(new Error('ANTHROPIC_API_KEY must be set in .env'));
    }

    const body = JSON.stringify({
      model: DEFAULT_MODEL,
      max_tokens: 1024,
      system: systemPrompt,
      messages: [
        { role: 'user', content: userPrompt }
      ],
      output_config: {
        format: {
          type: 'json_schema',
          schema: RESPONSE_SCHEMA
        }
      }
    });

    const req = https.request({
      method: 'POST',
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION
      }
    }, (res) => {
      res.setEncoding('utf8'); // keeps characters that arrive in two pieces whole
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode === 429) {
          const retryAfterSec = parseFloat(res.headers['retry-after'] || '1');
          const err = new Error('rate_limit');
          err.retryAfterMs = Math.ceil(retryAfterSec * 1000) + 200;
          return reject(err);
        }
        if (res.statusCode !== 200) {
          const err = new Error(`Anthropic ${res.statusCode}: ${data.slice(0, 500)}`);
          err.temporary = res.statusCode >= 500; // includes 529, overloaded
          return reject(err);
        }
        try {
          const parsed = JSON.parse(data);
          const textBlock = (parsed.content || []).find(b => b.type === 'text');
          if (!textBlock || !textBlock.text) {
            return reject(new Error('Anthropic response missing text content'));
          }
          resolve(JSON.parse(textBlock.text));
        } catch (err) {
          reject(new Error(`Failed to parse Anthropic response: ${err.message}`));
        }
      });
    });

    req.on('error', (err) => { err.temporary = true; reject(err); });
    req.write(body);
    req.end();
  });
}

async function callAnthropic(systemPrompt, userPrompt) {
  let attempt = 0;
  while (true) {
    try {
      return await callAnthropicOnce(systemPrompt, userPrompt);
    } catch (err) {
      const maxRetries = err.message === 'rate_limit' ? MAX_RETRIES : (err.temporary ? MAX_OUTAGE_RETRIES : 0);
      if (attempt < maxRetries) {
        const waitMs = Math.min(5000 * Math.pow(2, attempt), 60000);
        console.warn(`[AiTitleParser] ${err.message === 'rate_limit' ? 'Rate limited' : err.message} — waiting ${(waitMs / 1000).toFixed(0)}s before retry ${attempt + 1}/${maxRetries}`);
        await sleep(waitMs);
        attempt++;
      } else {
        throw err;
      }
    }
  }
}

// Resolves to null if the title could not be read. `errors`, if given, gets the reason.
async function parseTitle({ title, description, characterNames, channelHint, cacheKey }, errors = []) {
  const key = cacheKey || title;
  if (titleCache.has(key)) {
    return titleCache.get(key);
  }

  const promise = (async () => {
    try {
      const systemPrompt = buildSystemPrompt();
      const userPrompt = buildUserPrompt({ title, description, characterNames, channelHint });
      return await callAnthropic(systemPrompt, userPrompt);
    } catch (err) {
      console.error(`[AiTitleParser] Failed to parse "${title}":`, err.message);
      errors.push(`"${title}" (${err.message})`);
      return null;
    }
  })();

  titleCache.set(key, promise);
  return promise;
}

async function parseTitlesBatch(items, errors = [], concurrency = DEFAULT_CONCURRENCY) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      results[i] = await parseTitle(items[i], errors);
      if (cursor < items.length) {
        await sleep(REQUEST_DELAY_MS);
      }
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(concurrency, items.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}

module.exports = { parseTitle, parseTitlesBatch };

// No network: the request to Anthropic is faked.
const test = require('node:test');
const assert = require('node:assert');
const https = require('https');
const { PassThrough } = require('stream');

process.env.ANTHROPIC_API_KEY = 'test';
const { parseTitle } = require('../services/AiTitleParserService');

// Answers with `reply`, one byte at a time, and returns what was sent.
function fakeAnthropic(t, reply) {
  const sent = [];
  t.mock.method(https, 'request', (options, onResponse) => ({
    on() {},
    write(body) { sent.push(body); },
    end() {
      const res = new PassThrough();
      res.statusCode = 200;
      res.headers = {};
      onResponse(res);
      const bytes = Buffer.from(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(reply) }] }));
      for (const byte of bytes) res.write(Buffer.from([byte]));
      res.end();
    },
  }));
  return sent;
}

const REPLY = { isMatchVideo: true, team1: [{ name: 'ときど', characters: ['Ken'] }], team2: [{ name: 'Punk', characters: ['Cammy'] }] };

test('a long description is never cut through an emoji', async (t) => {
  const sent = fakeAnthropic(t, REPLY);
  const errors = [];
  // The emoji sits across the 600th unit, where the text used to be cut.
  await parseTitle({ title: 'emoji', description: `${'a'.repeat(599)}🔥${'b'.repeat(50)}`, characterNames: ['Ken'] }, errors);
  assert.deepStrictEqual(errors, []);
  const prompt = JSON.parse(sent[0]).messages[0].content;
  assert.doesNotMatch(prompt, /\p{Surrogate}/u);
  assert.ok(prompt.endsWith('a🔥…'));
});

test('a short description is sent whole', async (t) => {
  const sent = fakeAnthropic(t, REPLY);
  await parseTitle({ title: 'short', description: 'Ken 🔥 Cammy', characterNames: ['Ken'] });
  assert.ok(JSON.parse(sent[0]).messages[0].content.endsWith('Ken 🔥 Cammy'));
});

test('names survive a reply that arrives in pieces', async (t) => {
  fakeAnthropic(t, REPLY);
  assert.deepStrictEqual(await parseTitle({ title: 'pieces', description: '', characterNames: ['Ken'] }), REPLY);
});

// Searches YouTube for new channels and videos of online matches, tournament
// matches and montages. Results wait on the site's Import channels and Import
// review pages; nothing goes live from here.
//
// Usage:
//   node src/run-discover.js                       (writes to DB)
//   node src/run-discover.js --dry                 (shows what it would find)
//   node src/run-discover.js --searches 5          (default 12, about 150 quota units each)
//   node src/run-discover.js --only "Tekken 8"     (just searches containing this)

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const { createImporter } = require('../site-channels/importer');
const { createDiscovery } = require('../site-channels/discover');
const youtube = require('../site-channels/youtube');
const { fetchBrackets } = require('../site-channels/startgg');
const { mapCharacterNameToId } = require('../services/CharacterNameMapper');

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] || '' : null);

// Channels the older scrapers already import have their ids in these folders.
function scrapedChannels() {
  return ['../handler', '../config'].flatMap((folder) => {
    const dir = path.join(__dirname, folder);
    return fs.readdirSync(dir).flatMap((file) => fs.readFileSync(path.join(dir, file), 'utf8').match(/\bUC[\w-]{22}(?![\w-])/g) || []);
  });
}

async function main() {
  if (!process.env.DB_USERNAME || !process.env.DB_PASSWORD) throw new Error('DB_USERNAME and DB_PASSWORD must be set');
  const dryRun = process.argv.includes('--dry');
  const limit = option('--searches') === null ? 12 : Number(option('--searches'));
  if (!Number.isInteger(limit) || limit < 1 || limit > 60) throw new Error('--searches needs a number from 1 to 60');
  const only = option('--only') && new RegExp(option('--only').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

  const cluster = process.env.DB_CLUSTER || 'cluster0.vdh52.mongodb.net';
  const client = new MongoClient(
    `mongodb+srv://${encodeURIComponent(process.env.DB_USERNAME)}:${encodeURIComponent(process.env.DB_PASSWORD)}@${cluster}/?retryWrites=true&w=majority`,
    { serverSelectionTimeoutMS: 10000 },
  );
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || 'Fighters-Edge');
    if (!dryRun) {
      await db.collection('import-channels').createIndex({ YoutubeId: 1 }, { unique: true });
      await db.collection('import-videos').createIndex({ VideoId: 1 }, { unique: true });
    }
    const importer = createImporter({
      db, dryRun,
      adminId: process.env.ADMIN_USER_ID || '6314df6cc141db206893b6a7',
      services: { fetchBrackets, nickname: mapCharacterNameToId },
    });
    const discovery = createDiscovery({ db, importer, dryRun, skipChannels: scrapedChannels(), services: youtube });
    const t = await discovery.run({ limit, only });
    console.log(`\n${t.searches} search(es), ${t.looked} new channel(s) looked at: ${t.suggested} suggested, ${t.held} clip(s) sent to review${dryRun ? ' (dry run, nothing was saved)' : ''}`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

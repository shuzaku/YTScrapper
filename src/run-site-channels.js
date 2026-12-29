// Imports the channels added on the site (Admin > Import channels).
//
// Usage:
//   node src/run-site-channels.js                          (writes to DB)
//   node src/run-site-channels.js --dry                    (shows what it would do)
//   node src/run-site-channels.js --dry --tournaments UC...  (tries a channel that isn't added yet)
//
// A channel that fails doesn't stop the others. The exit code is 1 if any
// failed, so the scheduled run on GitHub shows up as failed.

require('dotenv').config();
const { MongoClient } = require('mongodb');
const { createImporter } = require('../site-channels/importer');
const { latestUploads } = require('../site-channels/youtube');
const { fetchBrackets } = require('../site-channels/startgg');
const { parseTitlesBatch } = require('../services/AiTitleParserService');
const { mapCharacterNameToId } = require('../services/CharacterNameMapper');

async function main() {
  if (!process.env.DB_USERNAME || !process.env.DB_PASSWORD) throw new Error('DB_USERNAME and DB_PASSWORD must be set');
  const dryRun = process.argv.includes('--dry');
  const trial = process.argv[process.argv.indexOf('--tournaments') + 1];
  const isTrial = process.argv.includes('--tournaments');
  if (isTrial && (!dryRun || !/^UC[\w-]{22}$/.test(trial || ''))) {
    throw new Error('--tournaments needs a channel id (UC...) and only works with --dry');
  }

  const cluster = process.env.DB_CLUSTER || 'cluster0.vdh52.mongodb.net';
  const client = new MongoClient(
    `mongodb+srv://${encodeURIComponent(process.env.DB_USERNAME)}:${encodeURIComponent(process.env.DB_PASSWORD)}@${cluster}/?retryWrites=true&w=majority`,
    { serverSelectionTimeoutMS: 10000 },
  );
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || 'Fighters-Edge');
    const importer = createImporter({
      db,
      dryRun,
      adminId: process.env.ADMIN_USER_ID || '6314df6cc141db206893b6a7',
      services: { latestUploads, fetchBrackets, parseTitles: parseTitlesBatch, nickname: mapCharacterNameToId },
    });

    const channels = isTrial
      ? [{ Name: trial, YoutubeId: trial, Kind: 'tournaments' }]
      : await db.collection('import-channels').find({ Enabled: true }).toArray();
    console.log(`${channels.length} channel(s) to import${dryRun ? ' (dry run, nothing is saved)' : ''}`);
    if (!dryRun) {
      await db.collection('import-videos').createIndex({ VideoId: 1 }, { unique: true });
      await importer.finishInterrupted();
    }

    const failed = [];
    for (const channel of channels) {
      console.log(`\n${channel.Name}`);
      try {
        const { published, held, waiting, reasons } = await importer.runChannel(channel);
        console.log(`  total: ${published} published, ${held} held for review, ${waiting} video(s) waiting`);
        Object.entries(reasons).sort((a, b) => b[1] - a[1]).forEach(([reason, n]) => console.log(`    ${n} x ${reason}`));
      } catch (error) {
        console.error(`  failed: ${error.message}`);
        failed.push(channel.Name);
      }
    }
    if (failed.length) {
      console.error(`\n${failed.length} channel(s) failed: ${failed.join(', ')}`);
      process.exitCode = 1;
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

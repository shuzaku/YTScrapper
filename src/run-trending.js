// Updates the site's "Trending this week" matches from YouTube view counts.
//
// Usage:
//   node src/run-trending.js         (writes to DB)
//   node src/run-trending.js --dry   (shows what it would pick)

require('dotenv').config();
const { MongoClient } = require('mongodb');
const { updateTrending } = require('../site-channels/trending');
const { videoDetails } = require('../site-channels/youtube');

async function main() {
  if (!process.env.DB_USERNAME || !process.env.DB_PASSWORD) throw new Error('DB_USERNAME and DB_PASSWORD must be set');
  const dryRun = process.argv.includes('--dry');
  const cluster = process.env.DB_CLUSTER || 'cluster0.vdh52.mongodb.net';
  const client = new MongoClient(
    `mongodb+srv://${encodeURIComponent(process.env.DB_USERNAME)}:${encodeURIComponent(process.env.DB_PASSWORD)}@${cluster}/?retryWrites=true&w=majority`,
    { serverSelectionTimeoutMS: 10000 },
  );
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || 'Fighters-Edge');
    const { checked, picked } = await updateTrending({ db, videoDetails, dryRun });
    console.log(`${checked} video(s) checked, ${picked.length} trending${dryRun ? ' (dry run, nothing was saved)' : ''}`);
    picked.forEach((match) => console.log(`  ${match.Views} views  ${match.MatchId}  ${match.Title}`));
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

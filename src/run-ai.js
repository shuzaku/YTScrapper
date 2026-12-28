// Standalone runner for AI-powered channel handlers only.
// Does NOT start Express or any bespoke scrapers.
//
// Usage:
//   node src/run-ai.js          (writes to DB)
//   node src/run-ai.js --dry    (preview only — no DB writes)
//
// A channel that fails doesn't stop the others. The exit code is 1 if any
// channel failed, so the scheduled run on GitHub shows up as failed.

let dotenv = require('dotenv');
dotenv.config();
require('module-alias/register');

const mongoose = require('mongoose');
const { aiChannels } = require('../config/ai-channels');
const createAiHandler = require('../handler/ai-replay-channel');

if (!process.env.DB_USERNAME || !process.env.DB_PASSWORD) {
  console.error('ERROR: DB_USERNAME and DB_PASSWORD must be set in .env');
  process.exit(1);
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ERROR: ANTHROPIC_API_KEY must be set in .env');
  process.exit(1);
}

const globalDryRun = process.argv.includes('--dry');

const dbCluster = process.env.DB_CLUSTER || 'cluster0.vdh52.mongodb.net';
const dbName = process.env.DB_NAME || 'Fighters-Edge';
const connectionString = `mongodb+srv://${encodeURIComponent(process.env.DB_USERNAME)}:${encodeURIComponent(process.env.DB_PASSWORD)}@${dbCluster}/${dbName}?retryWrites=true&w=majority`;

mongoose.set('strictQuery', false); // same filter behavior as Mongoose 5
mongoose.set('autoCreate', false); // don't create missing collections on connect
mongoose.connect(connectionString, {
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
}).catch(err => {
  console.error('MongoDB connection error:', err.message);
  process.exit(1);
});

const db = mongoose.connection;
db.on('error', (err) => console.error('MongoDB error:', err));

db.once('open', async function () {
  console.log('✓ MongoDB connected');

  if (globalDryRun) {
    console.log('⚠️  --dry flag set: no DB writes will be performed\n');
  }

  console.log(`Running ${aiChannels.length} AI handler(s) sequentially...\n`);

  const failedChannels = [];

  for (const cfg of aiChannels) {
    try {
      console.log(`\n▶ Starting: ${cfg.name}`);
      await createAiHandler(Object.assign({}, cfg, { dryRun: cfg.dryRun || globalDryRun }))();
      console.log(`✓ Done: ${cfg.name}`);
    } catch (err) {
      console.error(`Failed handler for "${cfg.name}":`, err && err.message);
      failedChannels.push(cfg.name);
    }
  }

  console.log('\n✓ All channels processed.');
  if (failedChannels.length > 0) {
    console.error(`✗ ${failedChannels.length} of ${aiChannels.length} channel(s) failed: ${failedChannels.join(', ')}`);
    process.exit(1);
  }
  process.exit(0);
});

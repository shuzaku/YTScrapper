// Unified app for all fighting game channel scrapers
// Handlers organized by game: 2XKO, COTW, GBVR, GGST, SF6, T8

// 2XKO Handlers
const proReplays2xko = require("../handler/2xko-pro-replays");
const bestOfReplays2xko = require("../handler/best-of-2xko-replays");

// COTW (City of the Wolves) Handlers
const fatalFuryCOTWProReplays = require("../handler/fatal-fury-cotw-pro-replays");
const fatalFuryReplays = require("../handler/fatal-fury-replays");
const wolfFGC = require("../handler/wolf-fgc");

// GBVR (Granblue Fantasy Versus: Rising) Handlers
const gbvsrHighLevelReplays = require("../handler/gbvsr-high-level-replays");

// GGST (Guilty Gear Strive) Handlers
const ggstBattleCollection = require("../handler/ggst-battle-collection");
const ggstHighLevelGameplay = require("../handler/ggst-high-level-gameplay");
const ggstReplay = require("../handler/ggst-replay");

// SF6 (Street Fighter 6) Handlers
const sf6HighLevelReplays = require("../handler/sf6-high-level-replays");
const streetFighterReplays = require("../handler/street-fighter-replays");
const stremphoenix = require("../handler/stremphoenix");
const theFGCPlace = require("../handler/the-fgc-place");
const sf6RankedMatch = require("../handler/sf6-ranked-match");

// T8 (Tekken 8) Handlers
const fgcHub = require("../handler/fgc-hub");
const tekken8ReplayChannel = require("../handler/tekken-8-replay-channel");
const tekken8ReplaysTelly = require("../handler/tekken-8-replays-telly");
const tekken8Replays = require("../handler/tekken-8-replays");

const express = require('express')
const bodyParser = require('body-parser')
const morgan = require('morgan')
const cors = require('cors')

let dotenv = require('dotenv');
dotenv.config();
require('module-alias/register');

// Check if required environment variables are set
if (!process.env.DB_USERNAME || !process.env.DB_PASSWORD) {
  console.error('ERROR: DB_USERNAME and DB_PASSWORD must be set in .env file');
  process.exit(1);
}

// Build MongoDB connection string from environment variables
const dbCluster = process.env.DB_CLUSTER || 'cluster0.vdh52.mongodb.net';
const dbName = process.env.DB_NAME || 'Fighters-Edge';
var connectionString  = `mongodb+srv://${encodeURIComponent(process.env.DB_USERNAME)}:${encodeURIComponent(process.env.DB_PASSWORD)}@${dbCluster}/${dbName}?retryWrites=true&w=majority`;
var mongoose = require('mongoose');

const app = express()
app.use(morgan('combined'))
app.use(bodyParser.json())
app.use(cors())

// Handle unhandled promise rejections
process.on('unhandledRejection', (error) => {
  console.error('Unhandled Promise Rejection:', error);
  // Don't exit the process, just log the error
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  // Don't exit the process, just log the error
});

// MongoDB connection with better error handling
console.log('Attempting to connect to MongoDB...');
mongoose.set('strictQuery', false); // same filter behavior as Mongoose 5
mongoose.set('autoCreate', false); // don't create missing collections on connect
mongoose.connect(connectionString, {
  serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
  socketTimeoutMS: 45000, // Close sockets after 45s of inactivity
}).catch(err => {
  console.error('MongoDB connection error:', err.message);
  console.error('Please check:');
  console.error('1. DB_USERNAME and DB_PASSWORD are set correctly in .env');
  console.error('2. MongoDB cluster is accessible');
  console.error('3. IP address is whitelisted in MongoDB Atlas');
});

var db = mongoose.connection;
db.on("error", (err) => {
  console.error("MongoDB connection error:", err);
});
db.on("disconnected", () => {
  console.warn("MongoDB disconnected");
});
db.on("reconnected", () => {
  console.log("MongoDB reconnected");
});
db.once("open", function () {
  console.log("✓ MongoDB connection succeeded");
  run();
});

app.listen(process.env.PORT || 8082);

function run(){
  console.log("Starting all channel scrapers...");
  
  // 2XKO
  console.log("Initializing 2XKO handlers...");
  proReplays2xko();
  bestOfReplays2xko();
  
  // COTW
  console.log("Initializing COTW handlers...");
  // fatalFuryCOTWProReplays();
  fatalFuryReplays();
  wolfFGC();
  
  // GBVR
  console.log("Initializing GBVR handlers...");
  gbvsrHighLevelReplays();
  
  // GGST
  console.log("Initializing GGST handlers...");
  ggstBattleCollection(); // Commented out if not needed
  ggstHighLevelGameplay();
  ggstReplay();
  
  // SF6
  console.log("Initializing SF6 handlers...");
  sf6HighLevelReplays();
  streetFighterReplays();
  stremphoenix();
  theFGCPlace();
  // sf6RankedMatch(); // AI handler — use `npm run ai` instead to avoid duplicate API usage
  
  // T8
  console.log("Initializing T8 handlers...");
  // fgcHub();
  tekken8ReplayChannel();
  tekken8ReplaysTelly();
  tekken8Replays();

  // AI-powered handlers — uncomment any entry below after filling in the
  // channel's Mongo Creator _id, YouTube channel ID, and gameId env var.
  // No per-channel parsing code required; the LLM extracts players and
  // characters from each title using the canonical character list.
  //
  // Set `dryRun: true` to preview matches in the console WITHOUT writing to
  // Match / Video / Creator. Note: new players are still auto-created during
  // ID resolution (visible in logs/added-players.txt) — only match/video
  // inserts are skipped.
  //
  // AI handlers are managed exclusively via `npm run ai` (src/run-ai.js).
  // Do not enable them here — running both simultaneously exhausts the
  // OpenAI tokens-per-minute budget and causes rate limit failures.
  //
  // console.log("Initializing AI handlers...");
  // const aiChannels = [ ... ];
  // aiChannels.forEach(cfg => createAiHandler(cfg)());

  console.log("All handlers initialized!");
}

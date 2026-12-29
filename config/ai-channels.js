// Shared AI channel definitions used by src/run-ai.js and AI handler files.
// Each entry maps to a Creator document in MongoDB.

const ObjectId = require('mongodb').ObjectId;
require('dotenv').config();

const aiChannels = [

  // ── 2XKO ──────────────────────────────────────────────────────────────────
  // NOTE: the "2XKO Pro Replays" / "(Best Of)" entries for channel
  // UCdppkT52RXi-pGvyibNIXNw were removed — that channel rebranded to
  // MARVEL TOKON Pro Replays and no longer hosts 2XKO videos. It is now
  // configured under the MARVEL Tokon section below.
  {
    id: ObjectId('6a2c093edcace7b8c4de532a'),
    youtubeId: 'UCUULKDufuCn_OSInbqNz50g',
    name: '2XKO Best Replays',
    // On GitHub, `npm run` goes through a shell that drops names starting with
    // a digit, so fall back to the name the secret is stored under.
    gameId: process.env['2XKO_GAME_ID'] || process.env.TWOXKO_GAME_ID,
    channelHint: 'Titles follow: ▰ Player1 (Char1 & Char2) vs Player2 (Char3 & Char4). Each player can use two characters in this tag team game.',
    dryRun: false,
  },

  // ── FATAL FURY: City of the Wolves ────────────────────────────────────────
  {
    id: ObjectId('68065a4b7f6d57451ab6966a'),
    youtubeId: 'UC3q-Hf_qmSiXhvZqoepRaIA',
    name: 'FATAL FURY REPLAYS ▰ City of the Wolves',
    gameId: process.env.COTW_GAME_ID,
    channelHint: 'Titles contain "COTW" and "vs". Format: ▰ player1 ( character ) vs player2 ( character ). Characters in parentheses.',
    dryRun: false,
  },
  {
    id: ObjectId('6806562e7f6d57451ab69667'),
    youtubeId: 'UC38zYum58FDDifYjjWArZ6w',
    name: 'Wolf FGC',
    gameId: process.env.COTW_GAME_ID,
    channelHint: 'Titles contain "FF:COTW" and "vs". Ignore emojis. After FF:COTW: player1 ( character ) vs player2 ( character ). Characters in parentheses.',
    dryRun: false,
  },

  // ── Granblue Fantasy Versus: Rising ───────────────────────────────────────
  {
    id: ObjectId('67fd848631ba87b8996fa833'),
    youtubeId: 'UCDYE2Sozq0c7052TSMTE9OA',
    name: 'Granblue Fantasy Versus: High Level Replays',
    gameId: process.env.GBVSR_GAME_ID,
    channelHint: 'Titles may start with "GBVSR" then 🔥 player1 ( character ) vs player2 ( character ). Characters in parentheses. Ignore the word "ranked" inside parentheses if present.',
    dryRun: false,
  },

  // ── Guilty Gear Strive ────────────────────────────────────────────────────
  {
    id: ObjectId('6397febaebbedd0023fdca95'),
    youtubeId: 'UCu8olUM72Dagi8E_BoJmPrQ',
    name: 'GGST Battle Collection',
    gameId: process.env.GGST_GAME_ID,
    channelHint: 'Example: GGST2.0➤Rank 5th NAGORIYUKI / 名残雪 [ TestYourLuck ] vs DAY 2 ROBO-KY / ロボカイ [ mixyous ]. Player tag is inside [ square brackets ]. Character is the English name before the "/" on each side (NAGORIYUKI, ROBO-KY). "robo" maps to Robo-Ky.',
    dryRun: false,
  },
  {
    id: ObjectId('624e496f93693c3e2cfbc8ab'),
    youtubeId: 'UC9yCvz0M2Fzcn6d3gb0v2dA',
    name: 'GGST: High Level Gameplay',
    gameId: process.env.GGST_GAME_ID,
    channelHint: 'Format: ▰ player1 ( character ) vs player2 ( character ). Characters in parentheses.',
    dryRun: false,
  },
  {
    id: ObjectId('652e0c21a401037989ce5c31'),
    youtubeId: 'UC02g4N_lH8coWbU80fzW21w',
    name: 'GUILTY GEAR REPLAYS',
    gameId: process.env.GGST_GAME_ID,
    channelHint: 'Format: ... | player1 ( character ) vs player2 ( character ). Player1 comes after the "|" symbol. Characters in parentheses.',
    dryRun: false,
  },

  // ── MARVEL Tokon: Fighting Souls ──────────────────────────────────────────
  {
    id: ObjectId('6a75d659d28616029b5e537d'),
    youtubeId: 'UCdppkT52RXi-pGvyibNIXNw',
    name: 'MARVEL TOKON Pro Replays',
    gameId: process.env.TOKON_GAME_ID,
    channelHint: 'Format: Marvel Tokon ▰ PLAYER1 ( character ) vs PLAYER2 ( character ) ▰ MARVEL TOKON Pro level replays. Player names are the uppercase text before each set of parentheses; ignore the trailing "MARVEL TOKON Pro level replays" boilerplate. This channel also posted 2XKO videos — if the characters are not in the Marvel Tokon list above, set isMatchVideo=false.',
    dryRun: false,
  },
  {
    id: ObjectId('6a75d4bfd28616029b5e52fc'),
    youtubeId: 'UCC5UAHBrbxGnQtckHl3NejA',
    name: 'Tokon High Level Replays',
    gameId: process.env.TOKON_GAME_ID,
    channelHint: 'Format: MARVEL Tokon ▰ Player1 ( Char1/Char2 ) vs Player2 ( Char3/Char4 ) ▰ High Level Gameplay. This is a tag game — each player uses two characters separated by "/", so return both. "Tokon" is sometimes spelled "Tōkon". Expand abbreviations to the canonical names: "C. America" = Captain America, "B. Panther" = Black Panther, "G. Goblin" = Green Goblin, "Iron-Man" = Iron Man, "D. Doom" = Doctor Doom.',
    dryRun: false,
  },
  {
    id: ObjectId('6a79d556c7b5bf029b274b87'),
    youtubeId: 'UCINMbBZIJ0QJiDCbIU5GQ8w',
    name: 'Tokon Replays',
    gameId: process.env.TOKON_GAME_ID,
    channelHint: 'Format: MARVEL Tokon | player1 ( character ) vs player2 ( character ) | High Level Gameplay. Player names sit between the first "|" and the parentheses. Inside the parentheses a rank prefix such as "#1 Ranked" or "#3 Ranked" may precede the character name — strip it and return only the character.',
    dryRun: false,
  },
  {
    id: ObjectId('6a7b1c19460cc04ec00d5591'),
    youtubeId: 'UCS9rlg0buedM1-GyWi3CfPw',
    name: 'Hadouken Replays',
    gameId: process.env.TOKON_GAME_ID,
    channelHint: 'Format: TOKON ▰ PLAYER1 ( character ) vs ( character ) PLAYER2 👊【MARVEL TŌKON: Fighting Souls】. IMPORTANT: the right-hand side is reversed — for player2 the character comes BEFORE the player name. This channel also posts SF6 and other games; if the title does not start with "TOKON" or the characters are not in the Marvel Tokon list above, set isMatchVideo=false.',
    dryRun: false,
  },

  // ── Street Fighter 6 ──────────────────────────────────────────────────────
  {
    id: ObjectId('67f686aea385f17a3dc98d65'),
    youtubeId: 'UCi5rlUH3C4BzDB5-fRJ8hHg',
    name: 'SF6 High Level Replays',
    gameId: process.env.SF6_GAME_ID,
    channelHint: 'Format: ▰ player1 ( character ) vs player2 ( character ). Characters in parentheses. Ignore the word "ranked" inside parentheses if present.',
    dryRun: false,
  },
  {
    id: ObjectId('67f688cba385f17a3dc98d66'),
    youtubeId: 'UCZAqv0MYoVxGYuJRTWbIEFw',
    name: 'Street Fighter Replays',
    gameId: process.env.SF6_GAME_ID,
    channelHint: 'Format: 🔥 player1 ( character ) vs player2 ( character ). Characters in parentheses. Ignore the word "ranked" inside parentheses if present.',
    dryRun: false,
  },
  {
    id: ObjectId('6524dfb44a76ec1e525ff4e9'),
    youtubeId: 'UCVdCsvc0Mp4wJieMD0tvRoQ',
    name: 'Stremphoenix',
    gameId: process.env.SF6_GAME_ID,
    channelHint: 'Titles may have "| ChannelName |" prefix — use only the part after the last pipe. Format: ✨player1 [ character ] vs player2 [ character ]. Characters in square brackets, not parentheses.',
    dryRun: false,
  },
  {
    id: ObjectId('604847dd4fd4ab5b68a083ee'),
    youtubeId: 'UCx2dkBZglt1xlVMbzb63uCQ',
    name: 'The FGC Place',
    gameId: process.env.SF6_GAME_ID,
    channelHint: 'Format: sf6 🔥 player1 ( character ) vs player2 ( character ). Player names before parentheses, characters inside parentheses. Ignore the word "ranked" inside parentheses if present.',
    dryRun: false,
  },
  {
    id: ObjectId('6a09f5b3d03df1420bf35b71'),
    youtubeId: 'UCZYB-S793vtg3nPPr6JL88w',
    name: 'SF6 RANKED MATCH',
    gameId: process.env.SF6_GAME_ID,
    channelHint: 'SF6 ▰ Punk ( Sagat ) VS Nuckledu ( Dee Jay ) ▰ H.L.G. → ▰ player1 ( character ) VS player2 ( character ) ▰ H.L.G.',
    dryRun: false,
  },

  // ── Tekken 8 ──────────────────────────────────────────────────────────────
  {
    id: ObjectId('67fbf54a67f9d18b75c3c4e6'),
    youtubeId: 'UCImZV46ny462TWYU31ofzSw',
    name: 'Tekken 8 Replays Channel',
    gameId: process.env.T8_GAME_ID,
    channelHint: 'Format: ▰ player1 ( character ) vs player2 ( character ). Characters in parentheses. Strip sponsor/team prefix before "|" and flag emojis from player names. Ignore "ranked" in character field if present.',
    dryRun: false,
  },
  {
    id: ObjectId('67fbfcf567f9d18b75c3c4e9'),
    youtubeId: 'UCab17MxxnFtAhGsJVTkSkCg',
    name: 'Tekken 8 Replays Telly',
    gameId: process.env.T8_GAME_ID,
    channelHint: 'Format: ▰ player1 ( character ) vs player2 ( character ). Characters in parentheses. Strip sponsor/team prefix before "|" and flag emojis from player names.',
    dryRun: false,
  },
  {
    id: ObjectId('67fbfdbf67f9d18b75c3c4ea'),
    youtubeId: 'UC90YV4BSSHBG_a77vO6DOvw',
    name: 'Tekken 8 Replays',
    gameId: process.env.T8_GAME_ID,
    channelHint: 'Format: 🔥 player1 ( character ) vs player2 ( character ). Characters in parentheses. Strip sponsor/team prefix before "|" and flag emojis from player names. Ignore "ranked" in character field if present.',
    dryRun: false,
  },

];

module.exports = { aiChannels };

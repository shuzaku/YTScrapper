// AI-powered handler for SF6 RANKED MATCH (no bespoke regex parser).
// Channel: https://www.youtube.com/@SF6-RANKED-MATCH (UCZYB-S793vtg3nPPr6JL88w)

var ObjectId = require('mongodb').ObjectId;
var createAiHandler = require('./ai-replay-channel');
require('dotenv').config();

var config = {
  id: ObjectId('6a09f5b3d03df1420bf35b71'),
  youtubeId: 'UCZYB-S793vtg3nPPr6JL88w',
  name: 'SF6 RANKED MATCH',
  gameId: process.env.SF6_GAME_ID,
  channelHint: 'SF6 ▰ Punk ( Sagat ) VS Nuckledu ( Dee Jay ) ▰ H.L.G. → ▰ player1 ( character ) VS player2 ( character ) ▰ H.L.G.',
};

module.exports = createAiHandler(config);

/**
 * CharacterNameMapper Router
 * Routes character name mapping requests to game-specific mappers
 */

var COTWMapper = require('./COTWMapper');
var SF6Mapper = require('./SF6Mapper');
var GGSTMapper = require('./GGSTMapper');
var T8Mapper = require('./T8Mapper');
var GBVRMapper = require('./GBVRMapper');
var TokonMapper = require('./TokonMapper');

// Game ID mappings from Fighters-Edge.games.csv
// Maps game IDs to their corresponding mappers
var GAME_ID_MAP = {
  // Guilty Gear Strive
  '606d42021ddff92064798667': GGSTMapper,
  
  // Granblue Fantasy Versus Rising
  '6066bf970508cf858c0f538f': GBVRMapper,
  
  // Street Fighter 6
  '634645f85d8bf70023c99296': SF6Mapper,
  
  // Tekken 8
  '67344ae075ab4c002162ac71': T8Mapper,
  
  // FATAL FURY: City of the Wolves
  '67c358569ce15c00218b5873': COTWMapper,

  // MARVEL Tokon: Fighting Souls
  '6a7484b2d28616029b5e4e4a': TokonMapper
};

/**
 * Maps character name to ID based on game
 * @param {string} name - Character name to map
 * @param {string|Object} gameId - Game ID (ObjectId or string) to determine which mapper to use
 * @returns {string|false} Character ID or false if not found
 */
function mapCharacterNameToId(name, gameId) {
  if (!name || !gameId) {
    return false;
  }

  // Convert gameId to string for comparison (handles ObjectId objects)
  var gameIdStr = gameId.toString();

  // Check if gameId matches any known game ID
  var mapper = GAME_ID_MAP[gameIdStr];
  
  if (mapper) {
    // Use the specific mapper for this game
    return mapper.mapCharacterNameToId(name);
  }

  // If gameId doesn't match any known game, return false
  // (No fallback to all mappers to avoid incorrect mappings)
  return false;
}

/**
 * Cleans character name (SF6 specific, but available for all games)
 * @param {string} name - Character name to clean
 * @returns {string} Cleaned character name
 */
function cleanCharacterName(name) {
  return SF6Mapper.cleanCharacterName(name);
}

module.exports = { mapCharacterNameToId, cleanCharacterName };

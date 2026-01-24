/**
 * CharacterNameMapper for SF6 (Street Fighter 6)
 * Handles game-specific character name variations, spelling corrections, and name cleaning
 */

// Helper function to clean character names by removing emojis and special characters
function cleanCharacterName(name) {
  if (!name) return '';
  
  // Remove emojis and other Unicode symbols (keeps only letters, numbers, spaces, and basic punctuation)
  var cleaned = name
    .replace(/[\u{1F600}-\u{1F64F}]/gu, '') // Emoticons
    .replace(/[\u{1F300}-\u{1F5FF}]/gu, '') // Misc Symbols and Pictographs
    .replace(/[\u{1F680}-\u{1F6FF}]/gu, '') // Transport and Map
    .replace(/[\u{1F1E0}-\u{1F1FF}]/gu, '') // Flags
    .replace(/[\u{2600}-\u{26FF}]/gu, '') // Misc symbols
    .replace(/[\u{2700}-\u{27BF}]/gu, '') // Dingbats
    .replace(/[^\u0000-\u007F]/g, '') // Remove all non-ASCII characters
    .replace(/[^a-zA-Z0-9\s-_]/g, '') // Remove special characters except hyphens and underscores
    .trim();
  
  return cleaned;
}

function mapCharacterNameToId(name) {
  // Clean the input name first
  var cleanedName = cleanCharacterName(name);
  var nameToCheck = cleanedName.toLowerCase();
  var characterId = false;

  // M. Bison / Vega / Dictator
  if (nameToCheck.includes('bison') || nameToCheck.includes('vega') || nameToCheck.includes('dictator')) {
    characterId = '67343de775ab4c002162ac39';
  }
  
  // Elena
  if (nameToCheck.includes('elena')) {
    characterId = '683fcdd1910e270022ff96f9';
  }
  
  // Sagat
  if (nameToCheck.includes('sagat')) {
    characterId = '689212958e21c500222187c7';
  }
  
  // E. Honda
  if (nameToCheck.includes('honda')) {
    characterId = '634645f95d8bf70023c992a3';
  }
  
  // Dee Jay
  if (nameToCheck.includes('dee')) {
    characterId = '64814e204f289a00214ddd05';
  }
  
  // C. Viper
  if (nameToCheck.includes('viper')) {
    characterId = '68ef0b1638aafd0022ea947b';
  }

  return characterId;
}

module.exports = { mapCharacterNameToId, cleanCharacterName };

/**
 * CharacterNameMapper for T8 (Tekken 8)
 * Handles game-specific character name variations and spelling corrections
 */

function mapCharacterNameToId(name) {
  var nameLower = name.toLowerCase();
  var characterId = false;

  // Armor King (checked first as special case)
  if (nameLower.includes('armor')) {
    characterId = '68edc23dffda840022f74ac6';
  }
  
  // Jack-8 / Jack
  if (nameLower.includes('jack')) {
    characterId = '67344ae175ab4c002162ac7a';
  }
  
  // Fahkumram
  if (nameLower.includes('fahk')) {
    characterId = '686d5c309024c80022105018';
  }
  
  // Miiary
  if (nameLower.includes('miary')) {
    characterId = '692e5e42d81a1e0002b2625f';
  }

  return characterId;
}

module.exports = { mapCharacterNameToId };

/**
 * CharacterNameMapper for GBVR (Granblue Fantasy Versus: Rising)
 * Handles game-specific character name variations and spelling corrections
 */

function mapCharacterNameToId(name) {
  var nameLower = name.toLowerCase();
  var characterId = false;

  // Galleon
  if (nameLower.includes('galleon')) {
    characterId = '683737e12d07f90022f129de';
  }
  
  // Wilnas
  if (nameLower.includes('wilnas')) {
    characterId = '689212ff8e21c500222187cc';
  }

    // Ilsa
    if (nameLower.includes('ilsa')) {
      characterId = '698cc128bd615e0002ee24df';
    }

  return characterId;
}

module.exports = { mapCharacterNameToId };

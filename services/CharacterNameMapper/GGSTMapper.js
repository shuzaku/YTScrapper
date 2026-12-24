/**
 * CharacterNameMapper for GGST (Guilty Gear Strive)
 * Handles game-specific character name variations and spelling corrections
 */

function mapCharacterNameToId(name) {
  var nameLower = name.toLowerCase();
  var characterId = false;

  // Zato-1
  if (nameLower.includes('zato')) {
    characterId = '606d42021ddff9206479866e';
  }
  
  // Jack-O'
  if (nameLower.includes('jack')) {
    characterId = '612c2d1d3b6e7a7404e22d99';
  }
  
  // Happy Chaos
  if (nameLower.includes('happy')) {
    characterId = '61d0e09dff98265430e0cc1f';
  }
  
  // A.B.A
  if (nameLower.includes('aba')) {
    characterId = '606d42021ddff92064798667';
  }
  
  // Dizzy
  if (nameLower.includes('dizzy')) {
    characterId = '606d42021ddff92064798667';
  }
  
  // Unika
  if (nameLower.includes('unika')) {
    characterId = '6835f0a19803b300221667a5';
  }
  
  // Bedman?
  if (nameLower.includes('bed')) {
    characterId = '642e55e6fc5ba10021d79192';
  }
  
  // A.B.A (alternative spelling)
  if (nameLower.includes('a.b')) {
    characterId = '6745575fddd49d0021ce3a77';
  }
  
  // Lucy
  if (nameLower.includes('lucy')) {
    characterId = '68ab59e32f8be80022c77303';
  }

  // Robo-Ky
  if (nameLower.includes('robo')) {
    characterId = '6a465c90d28616029b5e015e';
  }

  return characterId;
}

module.exports = { mapCharacterNameToId };

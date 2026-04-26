/**
 * CharacterNameMapper for COTW (City of the Wolves)
 * Handles game-specific character name variations and spelling corrections
 */

function mapCharacterNameToId(name) {
  var nameLower = name.toLowerCase();
  var characterId = false;

  // Rock Howard
  if (nameLower.includes('rock') || nameLower.includes('howard')) {
    characterId = '67c359836f9ae2e8686afe5e';
  }
  
  // Kim Kaphwan / Dong Hwan
  if (nameLower.includes('kim') || nameLower.includes('dong') || nameLower.includes('hwan')) {
    characterId = '67c359836f9ae2e8686afe55';
  }
  
  // Vox Reaper
  if (nameLower.includes('vox') || nameLower.includes('reaper')) {
    characterId = '67c359836f9ae2e8686afe61';
  }
  
  // Mai Shiranui
  if (nameLower.includes('mai')) {
    characterId = '67c359836f9ae2e8686afe5b';
  }
  
  // Hotaru Futaba
  if (nameLower.includes('hotaru')) {
    characterId = '67c359836f9ae2e8686afe57';
  }
  
  // Billy Kane
  if (nameLower.includes('billy')) {
    characterId = '67c359826f9ae2e8686afe54';
  }
  
  // Terry Bogard
  if (nameLower.includes('terry')) {
    characterId = '67c359836f9ae2e8686afe5f';
  }
  
  // Jenet
  if (nameLower.includes('jenet')) {
    characterId = '67c359836f9ae2e8686afe58';
  }
  
  // Kain R. Heinlein
  if (nameLower.includes('kain')) {
    characterId = '67c359836f9ae2e8686afe59';
  }
  
  // Kevin Rian / Marco Rodrigues / Cristiano Ronaldo / Salvatore Ganacci
  // Note: All mapping to same ID - verify if this is correct
  if (nameLower.includes('kevin') || nameLower.includes('rian') || 
      nameLower.includes('marco') || nameLower.includes('rodrigues') ||
      nameLower.includes('cristiano') || nameLower.includes('ronaldo') ||
      nameLower.includes('salvatore') || nameLower.includes('ganacci')) {
    characterId = '67c359836f9ae2e8686afe5a';
  }
  
  // Hokutomaru
  if (nameLower.includes('hokutomaru')) {
    characterId = '68064fe3b77673002105df63';
  }
  
  // Andy Bogard
  if (nameLower.includes('andy')) {
    characterId = '685b6dc190fe5700228dd267';
  }
  
  // Ken Masters
  if (nameLower.includes('ken')) {
    characterId = '68912793d5aa970022bfc76c';
  }
  
  // Joe Higashi
  if (nameLower.includes('joe')) {
    characterId = '68ed291bcbb3af0022c4338f';
  }
  
  // Chun-Li
  if (nameLower.includes('chun')) {
    characterId = '690c1ec9361e680002b0f966';
  }
  
  // Big
  if (nameLower.includes('big')) {
    characterId = '69385578a185be00027b0063';
  }

    // Big
    if (nameLower.includes('geese') || nameLower.includes('nightmare')) {
      characterId = '69a07c995c5cb200021d6e6d';
    }

    if (nameLower.includes('blue') || nameLower.includes('mary')) {
      characterId = '69c61950102b070002beacbf';
    }

    if (nameLower.includes('wolfgang') || nameLower.includes('krauser')) {
      characterId = '69edaa33a58bcc0293336c35';
    }

  return characterId;
}

module.exports = { mapCharacterNameToId };

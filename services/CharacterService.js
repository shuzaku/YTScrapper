var Character = require("../models/characters");
var CharacterNameMapper = require("./CharacterNameMapper");

function getCharacters(gameId) {
  console.log('getting characters...')
  return new Promise((resolve, reject) => {
    Character.find({}, 'Name GameId', function (error, characters) {
      if (error) { console.error(error); reject() }
      resolve(characters) 
    })
  });
}

function getCharacterIdByName(name, characterList, gameId) {
  // First try to find matches in character list (returns array like 2xko version)
  var characters = characterList.filter(c => name.toLowerCase().includes(c.Name.toLowerCase()));
  var characterIds = [];
  
  if (characters && characters.length > 0) {
    // Return all matches as array
    characters.forEach(character => {
      characterIds.push(character._id);
    });
  } else {
    // Use game-specific name mapper for variations and spelling corrections
    if (gameId) {
      // Handle both ObjectId and string gameId
      var gameIdStr = gameId.toString();
      var mappedId = CharacterNameMapper.mapCharacterNameToId(name, gameIdStr);
      if (mappedId) {
        characterIds.push(mappedId);
      }
    }
  }

  return characterIds;
}

module.exports = { getCharacters, getCharacterIdByName };
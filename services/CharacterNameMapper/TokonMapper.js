/**
 * CharacterNameMapper for MARVEL Tokon: Fighting Souls
 * Handles game-specific character name variations and spelling corrections.
 *
 * Only reached when the raw name does not already contain a canonical DB name
 * (see CharacterService.getCharacterIdByName), so this mostly covers hyphen /
 * spacing differences and the abbreviations replay channels use in titles
 * (e.g. "C. America", "B. Panther", "G. Goblin").
 */

function mapCharacterNameToId(name) {
  var nameLower = name.toLowerCase();
  var characterId = false;

  // Storm
  if (nameLower.includes('storm') || nameLower.includes('ororo')) {
    characterId = '6a7484b2d28616029b5e4e4d';
  }

  // Magik
  if (nameLower.includes('magik') || nameLower.includes('illyana')) {
    characterId = '6a7484b2d28616029b5e4e4e';
  }

  // Wolverine
  if (nameLower.includes('wolverine') || nameLower.includes('wolvie') || nameLower.includes('logan')) {
    characterId = '6a7484b2d28616029b5e4e4f';
  }

  // Danger
  if (nameLower.includes('danger')) {
    characterId = '6a7484b2d28616029b5e4e50';
  }

  // Spider-Man ("Spiderman", "Spider Man", "Spidey")
  if (nameLower.includes('spider') || nameLower.includes('spidey')) {
    characterId = '6a7484b2d28616029b5e4e51';
  }

  // Ms. Marvel ("Ms Marvel", "MsMarvel", "Kamala")
  if (nameLower.includes('ms marvel') || nameLower.includes('msmarvel') ||
      nameLower.includes('ms. marvel') || nameLower.includes('kamala')) {
    characterId = '6a7484b2d28616029b5e4e52';
  }

  // Star-Lord ("Star Lord", "StarLord", "Peter Quill")
  if (nameLower.includes('star lord') || nameLower.includes('starlord') ||
      nameLower.includes('star-lord') || nameLower.includes('quill')) {
    characterId = '6a7484b2d28616029b5e4e53';
  }

  // Peni Parker
  if (nameLower.includes('peni')) {
    characterId = '6a7484b2d28616029b5e4e54';
  }

  // Captain America ("C. America", "Cap America", "Cap", "Steve Rogers")
  if (nameLower.includes('america') || nameLower.includes('cap america') ||
      nameLower.includes('rogers') || nameLower === 'cap') {
    characterId = '6a7484b2d28616029b5e4e55';
  }

  // Iron Man ("Iron-Man", "Ironman", "Tony Stark")
  if (nameLower.includes('iron') || nameLower.includes('stark')) {
    characterId = '6a7484b2d28616029b5e4e56';
  }

  // Black Panther ("B. Panther", "T'Challa")
  if (nameLower.includes('panther') || nameLower.includes('challa')) {
    characterId = '6a7484b2d28616029b5e4e57';
  }

  // Hulk
  if (nameLower.includes('hulk') || nameLower.includes('banner')) {
    characterId = '6a7484b2d28616029b5e4e58';
  }

  // Doctor Doom ("Dr Doom", "Dr. Doom", "Victor Von Doom")
  if (nameLower.includes('doom')) {
    characterId = '6a7484b2d28616029b5e4e59';
  }

  // Magneto
  if (nameLower.includes('magneto') || nameLower.includes('erik lehnsherr')) {
    characterId = '6a7484b2d28616029b5e4e5a';
  }

  // Green Goblin ("G. Goblin", "Norman Osborn")
  if (nameLower.includes('goblin') || nameLower.includes('osborn')) {
    characterId = '6a7484b2d28616029b5e4e5b';
  }

  // Carnage ("Cletus Kasady")
  if (nameLower.includes('carnage') || nameLower.includes('cletus')) {
    characterId = '6a7484b2d28616029b5e4e5c';
  }

  // Ghost Rider ("GhostRider", "G. Rider", "Johnny Blaze")
  if (nameLower.includes('ghost') || nameLower.includes('blaze')) {
    characterId = '6a7484b2d28616029b5e4e5d';
  }

  // Blade ("Eric Brooks")
  if (nameLower.includes('blade')) {
    characterId = '6a7484b2d28616029b5e4e5e';
  }

  // Deadpool ("Wade Wilson")
  if (nameLower.includes('deadpool') || nameLower.includes('wade wilson')) {
    characterId = '6a7484b2d28616029b5e4e5f';
  }

  // Loki
  if (nameLower.includes('loki')) {
    characterId = '6a7484b2d28616029b5e4e60';
  }

  // Champion (The Champion of the Universe / Tryco Slatterus)
  if (nameLower.includes('champion') || nameLower.includes('slatterus')) {
    characterId = '6a776c6fd28616029b5e682d';
  }

  return characterId;
}

module.exports = { mapCharacterNameToId };

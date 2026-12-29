// Things video descriptions list next to a character that are not characters.

const AVATAR_LEGENDS = '6a61a7cdd28616029b5e2b4c';
const TWOXKO = '68cba126f261500022897969';
const FUSES = new Set(['freestyle', 'doubledown', '2xassist', 'fury', 'pulse', 'juggernaut', 'sidekick']);

// Returns a test for one game: is this name, in this position, safe to leave out?
function extrasFor(gameId) {
  const id = String(gameId);
  // "Kyoshi, Rangi": one fighter, then a support that has no page on the site.
  if (id === AVATAR_LEGENDS) return (_name, position) => position > 0;
  if (id === TWOXKO) return (name) => FUSES.has(name.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return () => false;
}

module.exports = { extrasFor };

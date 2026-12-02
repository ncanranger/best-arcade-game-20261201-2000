// Seeded randomness for LUMEN REEF. Every run of the game draws from one mulberry32
// stream, so a seed always replays the same waves, the same screenshot scenes and
// the same decor. The stream itself is a plain function with two helpers pinned on
// it (getState / setState) so a caller can snapshot and restore it without knowing
// the internals. range / nextInt / shuffle are the only ways the game consumes it,
// which keeps the consumption order visible in the callers.

export function mulberry32(seed) {
  let state = seed >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }

  next.getState = function getState() {
    return state;
  };
  next.setState = function setState(value) {
    state = value >>> 0;
  };
  return next;
}

// Uniform float in [min, max). One draw.
export function range(random, min, max) {
  const span = max - min;
  if (!(span > 0)) throw new Error(`range needs max > min (got ${min}, ${max})`);
  return min + span * random();
}

// Uniform integer in [min, max). One draw — the same draw count as
// Math.floor(random() * (max - min)) + min, so callers can swap freely.
export function nextInt(random, min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max <= min) {
    throw new Error(`nextInt needs integer min < max (got ${min}, ${max})`);
  }
  return min + Math.floor(random() * (max - min));
}

// Fisher–Yates, in place on a copy. One draw per position, last to first.
export function shuffle(random, values) {
  const shuffled = values.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const held = shuffled[index];
    shuffled[index] = shuffled[other];
    shuffled[other] = held;
  }
  return shuffled;
}

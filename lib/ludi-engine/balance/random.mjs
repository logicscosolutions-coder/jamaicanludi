// Test tooling only: never exported by the engine package or imported by src/.
export function seededUint32(seed) {
  // FNV-1a string seed followed by Mulberry32. Fixed arithmetic, no Math.random.
  let state = 2166136261;
  for (const char of String(seed)) {
    state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  }
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  };
}

export function installWorkerRandom(seed) {
  let stream = "setup";
  let uuid = 0;
  const streams = new Map();
  Object.defineProperty(globalThis.crypto, "getRandomValues", {
    configurable: true,
    value(array) {
      if (!(array instanceof Uint32Array)) throw new Error("Unexpected engine RNG array type");
      if (!streams.has(stream)) streams.set(stream, seededUint32(`${seed}:${stream}`));
      const next = streams.get(stream);
      for (let i = 0; i < array.length; i++) array[i] = next();
      return array;
    },
  });
  // Hypothetical simulations generate event IDs. Keep them off the dice and
  // Easy-choice streams, or Hard's search changes the subsequent dice.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${(++uuid).toString(16).padStart(12, "0")}`,
  });
  return (name, fn) => {
    const before = stream;
    stream = name;
    try { return fn(); } finally { stream = before; }
  };
}

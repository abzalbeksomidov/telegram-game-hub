/**
 * Deterministic PRNG (Mulberry32) for reproducible tests and simulations,
 * plus secure CSPRNG Fisher-Yates shuffle when running on server/runtime.
 */
export interface RngSource {
  next(): number; // [0, 1)
  int(min: number, maxInclusive: number): number;
}

export function createSeededRng(seed: number): RngSource {
  let a = seed >>> 0;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, maxInclusive: number) {
      return min + Math.floor(next() * (maxInclusive - min + 1));
    },
  };
}

export function createCryptoRng(): RngSource {
  const getUint32 = (): number => {
    const g = globalThis as { crypto?: { getRandomValues?: (arr: Uint32Array) => Uint32Array } };
    if (g.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      g.crypto.getRandomValues(buf);
      return buf[0];
    }
    return Math.floor(Math.random() * 0xffffffff) >>> 0;
  };

  return {
    next: () => getUint32() / 4294967296,
    int(min: number, maxInclusive: number) {
      const range = maxInclusive - min + 1;
      if (range <= 1) return min;
      // Rejection sampling avoids modulo bias
      const limit = Math.floor(0x100000000 / range) * range;
      let val = getUint32();
      while (val >= limit) {
        val = getUint32();
      }
      return min + (val % range);
    },
  };
}

export function getRng(seed?: number): RngSource {
  return typeof seed === 'number' ? createSeededRng(seed) : createCryptoRng();
}

/** Secure Fisher-Yates shuffle (does not mutate input). */
export function fisherYatesShuffle<T>(items: readonly T[], rng?: RngSource): T[] {
  const arr = [...items];
  const source = rng ?? createCryptoRng();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = source.int(0, i);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function pickWeightedError(
  difficulty: 'easy' | 'medium' | 'hard',
  rng?: RngSource,
): boolean {
  const r = (rng ?? createCryptoRng()).next();
  if (difficulty === 'easy') return r < 0.45;
  if (difficulty === 'medium') return r < 0.16;
  return r < 0.02;
}

export function getBotDelayMs(difficulty: 'easy' | 'medium' | 'hard'): number {
  const rng = createCryptoRng();
  if (difficulty === 'easy') return rng.int(450, 1050);
  if (difficulty === 'medium') return rng.int(600, 1300);
  return rng.int(400, 950);
}

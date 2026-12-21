/**
 * The random deck generator's card pool: `commander-pool.json`, built from
 * Scryfall by scripts/deck-pool/gen-commander-pool.mjs (see that file for the
 * bit meanings) and served from R2 like the other data files.
 */
export interface PoolCard {
  name: string;
  cmc: number;
  /** Colour identity, WUBRG order; "" is colourless. */
  identity: string;
  types: number;
  roles: number;
  /** Popularity in Commander (EDHREC rank); lower is more played. */
  rank: number;
  flags: number;
}

export const TYPE = { creature: 1, land: 64 } as const;
export const ROLE = { ramp: 1, draw: 2, removal: 4, wipe: 8, tutor: 16, extraTurn: 32, landDenial: 64 } as const;
export const FLAG = { commander: 1, gameChanger: 2, basic: 4 } as const;

export function parsePool(json: unknown): PoolCard[] {
  const data = json as { v?: unknown; cards?: unknown };
  if (data?.v !== 1 || !Array.isArray(data.cards)) throw new Error("commander-pool.json: unexpected format");
  return data.cards.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== 7 || typeof row[0] !== "string" || typeof row[2] !== "string") {
      throw new Error("commander-pool.json: unexpected row");
    }
    const [name, cmc, identity, types, roles, rank, flags] = row as [string, number, string, number, number, number, number];
    return { name, cmc, identity, types, roles, rank, flags };
  });
}

let cached: Promise<PoolCard[]> | null = null;

/** Downloads the pool once per session; a failed download can be retried. */
export function loadCommanderPool(): Promise<PoolCard[]> {
  cached ??= fetch(__COMMANDER_POOL_URL__)
    .then((response) => {
      if (!response.ok) throw new Error(`commander-pool.json: HTTP ${response.status}`);
      return response.json();
    })
    .then(parsePool)
    .catch((error: unknown) => {
      cached = null;
      throw error;
    });
  return cached;
}

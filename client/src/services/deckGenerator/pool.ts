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
  /** EDHREC-style theme tags (THEME bits); 0 in a pool built before themes. */
  themes: number;
  /** Creature or kindred types, lower case, space separated. */
  subtypes: string;
  /** USD price in cents; -1 when unknown. */
  price: number;
  /** Creature types a commander's rules text names, lower case, space separated; "" in a pool built before them. */
  tribes: string;
  /** Colours whose basic land types a land without colours of its own looks for (Misty Rainforest: "UG"); "" otherwise. */
  fetches: string;
}

export const TYPE = { creature: 1, land: 64 } as const;
export const ROLE = { ramp: 1, draw: 2, removal: 4, wipe: 8, tutor: 16, extraTurn: 32, landDenial: 64 } as const;
export const FLAG = { commander: 1, gameChanger: 2, basic: 4 } as const;
export const THEME = {
  tokens: 1, counters: 2, lifegain: 4, sacrifice: 8, graveyard: 16, artifacts: 32, enchantments: 64, spellslinger: 128,
  landfall: 256, voltron: 512, flying: 1024, chaos: 2048, blink: 4096, treasure: 8192, wheels: 16384, mill: 32768,
} as const;

export function parsePool(json: unknown): PoolCard[] {
  const data = json as { v?: unknown; cards?: unknown; tribes?: Record<string, string>; fetches?: Record<string, string> };
  // v1 (seven columns) is what R2 serves until the next deploy rebuilds the pool as v2.
  const columns = data?.v === 1 ? 7 : data?.v === 2 ? 10 : 0;
  if (!columns || !Array.isArray(data.cards)) throw new Error("commander-pool.json: unexpected format");
  return data.cards.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== columns || typeof row[0] !== "string" || typeof row[2] !== "string") {
      throw new Error("commander-pool.json: unexpected row");
    }
    const [name, cmc, identity, types, roles, rank, flags, themes = 0, subtypes = "", price = -1] = row as [
      string, number, string, number, number, number, number, number?, string?, number?,
    ];
    return { name, cmc, identity, types, roles, rank, flags, themes, subtypes, price, tribes: data.tribes?.[name] ?? "", fetches: data.fetches?.[name] ?? "" };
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

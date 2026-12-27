import type { EmblemGame } from "../brand/Emblems";

export interface World {
  key: EmblemGame;
  name: string; // proper noun, not translated
  status: "openNow" | "preview" | "nextUp" | "planned";
  /** The game's own colour: the tile's top band and heading. */
  accent: string;
  /** Picture links for three cards that stand for the game, the first leading. */
  cards: [string, string, string];
  /** Where the game's own publisher sells its cards, lists them, or points to stores that do. */
  shop: { maker: string; url: string };
  /** Not ready for visitors: only the owner and admins see its tile. Its page still opens by address. */
  hidden?: true;
}

/** In the order the home page shows them: open games, then previews. */
export const WORLDS: World[] = [
  { key: "mtg", name: "Magic: The Gathering", status: "openNow", accent: "#e0c27a", cards: [
    "https://cards.scryfall.io/normal/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg",
    "https://cards.scryfall.io/normal/front/b/8/b8c5e74c-96e7-4a1f-93b7-14d776fe4b2d.jpg",
    "https://cards.scryfall.io/normal/front/7/6/7673784e-db4b-43a1-8d55-1bb9fc1e284f.jpg",
  ], shop: { maker: "Wizards of the Coast", url: "https://magic.wizards.com/en/shop" } },
  { key: "digimon", name: "DIGIMON_", status: "openNow", accent: "#39ff88", cards: [
    "https://world.digimoncard.com/images/cardlist/card/BT1-084.png",
    "https://world.digimoncard.com/images/cardlist/card/ST1-03.png",
    "https://world.digimoncard.com/images/cardlist/card/ST1-11.png",
  ], shop: { maker: "Bandai", url: "https://world.digimoncard.com/products/" } },
  { key: "lorcana", name: "Disney Lorcana", status: "preview", accent: "#f3d993", cards: [
    "https://cards.lorcast.io/card/digital/normal/crd_096f0a6be34a4134aaa682c768cceeec.avif",
    "https://cards.lorcast.io/card/digital/normal/crd_a0a1e1bb99794f04991929ced6001ae8.avif",
    "https://cards.lorcast.io/card/digital/normal/crd_331c3ce2f2a74490acc4b2bec16a0ad9.avif",
  ], shop: { maker: "Ravensburger", url: "https://www.ravensburger.us/en-US/products/disney-lorcana" } },
  { key: "onepiece", name: "One Piece", status: "preview", accent: "#ffb59e", cards: [
    "https://tcgplayer-cdn.tcgplayer.com/product/602790_in_1000x1000.jpg",
    "https://tcgplayer-cdn.tcgplayer.com/product/602789_in_1000x1000.jpg",
    "https://tcgplayer-cdn.tcgplayer.com/product/602808_in_1000x1000.jpg",
  ], shop: { maker: "Bandai", url: "https://en.onepiece-cardgame.com/products/" } },
  { key: "fab", name: "Flesh and Blood", status: "preview", accent: "#ff8a7f", cards: [
    "https://cdn.tcg.online/public/fab/assets/full/6acf8333022f7d2335605813b2de8898068f3c6b1ccc70d22443604670529a00.webp",
    "https://cdn.tcg.online/public/fab/assets/full/464f3e93e8a296ca95724ffc8bdc28e2152a7f1bc4a2cbd1a37d6b09dd570009.webp",
    "https://cdn.tcg.online/public/fab/assets/full/7f91091fdf0528e099f2b22bd6044a2de1b1abb2b0600709ec82c4e46b69d470.webp",
  ], shop: { maker: "Legend Story Studios", url: "https://fabtcg.com/locator/" } },
  { key: "swu", name: "Star Wars: Unlimited", status: "preview", accent: "#8fd6ff", cards: [
    "https://cdn.svc.asmodee.net/production-payload-swu/card_medias/0087_SWH01_LGVUX_Darth%20Vader_EN-1-400x557.webp",
    "https://cdn.svc.asmodee.net/production-payload-swu/card_medias/0051_SWH01_LBHUX_Luke%20Skywalker_EN-1-400x557.webp",
    "https://cdn.svc.asmodee.net/production-payload-swu/card_medias/0196_SWH02_SYHUX_Grogu_EN-400x559.webp",
  ], shop: { maker: "Asmodee", url: "https://store.asmodee.com/collections/star-wars-unlimited" } },
  { key: "gundam", name: "Gundam Card Game", status: "preview", accent: "#f5c518", cards: [
    "https://cdn.tcg.online/public/gundam/cards/eb01/EB01-041.webp",
    "https://cdn.tcg.online/public/gundam/cards/eb01/EB01-004.webp",
    "https://cdn.tcg.online/public/gundam/cards/gd01/GD01-024.webp",
  ], shop: { maker: "Bandai", url: "https://www.gundam-gcg.com/en/products/" } },
];

/** The games every visitor sees. */
export const PUBLIC_WORLDS = WORLDS.filter((world) => !world.hidden);

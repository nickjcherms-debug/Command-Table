import { THEME, type PoolCard } from "../pool";

/** A synthetic pool: enough of every role in black, green and colourless to build decks. */
export function fixturePool(): PoolCard[] {
  const cards: PoolCard[] = [];
  let rank = 1;
  const add = (name: string, identity: string, types: number, roles = 0, flags = 0, themes = 0, subtypes = "", price = 50) =>
    cards.push({ name, cmc: 1 + (rank % 6), identity, types, roles, rank: rank++, flags, themes, subtypes, price, tribes: "", fetches: "" });
  add("Black Commander", "B", 1, 0, 1);
  add("Golgari Commander", "BG", 1, 0, 1);
  add("Colourless Commander", "", 1, 0, 1);
  for (const [color, n] of [["B", 60], ["G", 60], ["", 40], ["BG", 20]] as const) {
    for (let i = 0; i < n; i++) add(`${color || "C"} Creature ${i}`, color, 1);
    for (let i = 0; i < 12; i++) add(`${color || "C"} Ramp ${i}`, color, 2, 1);
    for (let i = 0; i < 12; i++) add(`${color || "C"} Draw ${i}`, color, 16, 2);
    for (let i = 0; i < 10; i++) add(`${color || "C"} Removal ${i}`, color, 8, 4);
    for (let i = 0; i < 4; i++) add(`${color || "C"} Wipe ${i}`, color, 16, 8);
    for (let i = 0; i < 3; i++) add(`${color || "C"} Tutor ${i}`, color, 16, 16);
    for (let i = 0; i < 6; i++) add(`${color || "C"} Game Changer ${i}`, color, 4, 0, 2);
    for (let i = 0; i < 8; i++) add(`${color || "C"} Utility Land ${i}`, color, 64);
  }
  // Themed and tribal cards sit at the back of the rank order, so only a theme pulls them in.
  for (let i = 0; i < 40; i++) add(`B Lifegain ${i}`, "B", 1, 0, 0, THEME.lifegain);
  for (let i = 0; i < 30; i++) add(`G Elf ${i}`, "G", 1, 0, 0, 0, "elf druid");
  add("Lifegain Commander", "B", 1, 0, 1, THEME.lifegain);
  add("Elf Commander", "G", 1, 0, 1, 0, "elf warrior");
  for (let i = 0; i < 20; i++) add(`B Pricey ${i}`, "B", 1, 0, 0, 0, "", 5000);
  add("B Extra Turn", "B", 16, 32);
  add("B Armageddon", "B", 16, 64);
  for (const [name, identity] of [["Swamp", "B"], ["Forest", "G"], ["Wastes", ""]] as const) add(name, identity, 64, 0, 4);
  return cards;
}

import type { EmblemGame } from "../../../components/brand/Emblems";
import type { StartChoice } from "./GameStartPage";

/**
 * Tile art for each game's start page. Until a game has its own, its tiles show
 * the game's emblem. To add art: put the images in client/public/start-icons/<game>/
 * and list them here, e.g. digimon: { ai: "/start-icons/digimon/ai.webp", ... }.
 */
export const START_ICONS: Partial<Record<EmblemGame, Partial<Record<StartChoice, string>>>> = {};

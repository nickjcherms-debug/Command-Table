// Browser entry: forceteki's engine with card data held in memory instead of
// read from a folder. games/swu/build.mjs bundles this file for a web worker.
"use strict";

const { CardDataGetter } = require("../build/server/utils/cardData/CardDataGetter.js");
const { playMatch } = require("./selfplay.cjs");
const { SwuSession, SEATS, listLeaders } = require("./session.cjs");
const { checkDeck } = require("./decks.cjs");

/**
 * Card data from one JSON file: `cards` maps each internal name to its record,
 * and the rest are forceteki's index files (_cardMap.json and the others).
 */
class MemoryCardDataGetter extends CardDataGetter {
  static fromBundle(data) {
    const tokens = CardDataGetter.getTokenCardsDataSync((internalName) => data.cards[internalName]);
    const getter = new MemoryCardDataGetter(data.cardMap, tokens, data.allNonLeaderCardTitles, data.playableCardTitles, data.setCodeMap, data.leaderNames);
    getter.cards = data.cards;
    return getter;
  }

  getCardInternalAsync(relativePath) {
    return Promise.resolve(this.cards[relativePath]);
  }

  getRelativePathFromInternalName(internalName) {
    return internalName;
  }
}

module.exports = { MemoryCardDataGetter, playMatch, SwuSession, SEATS, listLeaders, checkDeck };

import { beforeEach, describe, expect, it } from "vitest";

import { DIGIMON_DECKS_KEY, isUserOwnedStorageKey } from "../../constants/storage";
import { testSavedDeckTxn } from "../../test/helpers/webLocks";
import { applyBackup, buildBackup, mergeDeckCollections } from "../backup";
import { computeBackupDigest } from "../cloudSync/backupDiff";
import {
  deleteDigimonDeck,
  loadSavedDecks,
  mergeSavedDecks,
  parseSavedDecks,
  saveDigimonDeck,
  type SavedDigimonDeck,
} from "../digimonDecks";

const deck = (id: string, updatedAt: number, name = id): SavedDigimonDeck => ({
  id,
  name,
  mainDeck: ["BT1-010"],
  eggDeck: [],
  legal: false,
  updatedAt,
});

beforeEach(() => localStorage.clear());

describe("saved Digimon decks", () => {
  it("saves, replaces by id, lists newest first and deletes", () => {
    saveDigimonDeck({ ...deck("a", 0), name: "First" }, 1);
    saveDigimonDeck({ ...deck("b", 0) }, 2);
    saveDigimonDeck({ ...deck("a", 0), name: "Renamed" }, 3);
    expect(loadSavedDecks().map((d) => [d.id, d.name])).toEqual([["a", "Renamed"], ["b", "b"]]);
    expect(deleteDigimonDeck("a").map((d) => d.id)).toEqual(["b"]);
  });

  it("drops malformed entries instead of failing", () => {
    expect(parseSavedDecks("not json")).toEqual([]);
    expect(parseSavedDecks(JSON.stringify([deck("ok", 1), { id: 3 }, null]))).toEqual([deck("ok", 1)]);
  });

  it("merges two devices: every deck, the newest copy of each", () => {
    const local = JSON.stringify([deck("both", 5, "local edit"), deck("local-only", 1)]);
    const cloud = JSON.stringify([deck("both", 3, "older cloud"), deck("cloud-only", 2)]);
    const merged = parseSavedDecks(mergeSavedDecks(local, cloud));
    expect(merged.map((d) => d.id).sort()).toEqual(["both", "cloud-only", "local-only"]);
    expect(merged.find((d) => d.id === "both")?.name).toBe("local edit");
    expect(mergeSavedDecks(null, null)).toBeNull();
  });

  it("is a user-owned key", () => {
    expect(isUserOwnedStorageKey(DIGIMON_DECKS_KEY)).toBe(true);
  });
});

describe("member backup", () => {
  it("carries Digimon decks through a backup and restore", () => {
    saveDigimonDeck(deck("a", 0), 1);
    const backup = buildBackup();
    localStorage.clear();
    applyBackup(testSavedDeckTxn, backup, "overwrite");
    expect(loadSavedDecks().map((d) => d.id)).toEqual(["a"]);
  });

  it("keeps local Digimon decks when restoring a backup made before they existed", () => {
    saveDigimonDeck(deck("mine", 0), 1);
    const { digimonDecks: _omitted, ...oldBackup } = buildBackup();
    applyBackup(testSavedDeckTxn, oldBackup, "overwrite");
    expect(loadSavedDecks().map((d) => d.id)).toEqual(["mine"]);
  });

  it("merges decks from both sides in merge mode and in cloud conflict merges", () => {
    saveDigimonDeck(deck("cloud", 0), 1);
    const cloud = buildBackup();
    localStorage.clear();
    saveDigimonDeck(deck("local", 0), 2);
    expect(parseSavedDecks(mergeDeckCollections(buildBackup(), cloud).digimonDecks).map((d) => d.id).sort()).toEqual(["cloud", "local"]);
    applyBackup(testSavedDeckTxn, cloud, "merge");
    expect(loadSavedDecks().map((d) => d.id).sort()).toEqual(["cloud", "local"]);
  });

  it("leaves the backup digest unchanged for profiles without Digimon decks", async () => {
    const withField = buildBackup();
    const { digimonDecks: _omitted, ...withoutField } = withField;
    expect(withField.digimonDecks).toBeNull();
    expect(await computeBackupDigest(withField)).toBe(await computeBackupDigest(withoutField));
    saveDigimonDeck(deck("a", 0), 1);
    expect(await computeBackupDigest(buildBackup())).not.toBe(await computeBackupDigest(withoutField));
  });
});

// Browser build: replaces #api/engine/snapshot/getEngineCodeFingerprint.
// Upstream hashes the engine's source files on disk to tag snapshots and
// search tasks. The browser bundle has no files, and every snapshot it makes
// is consumed by the same bundle, so the pinned Aegis commit is the identity.
declare const __AEGIS_COMMIT__: string;

export function getEngineCodeFingerprint(): string {
  return `commandtable-digimon:${__AEGIS_COMMIT__}`;
}

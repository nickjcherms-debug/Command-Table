// Per-deployment configuration, served at /config.js and read before the app
// bundle. This copy is an empty placeholder: official builds keep the defaults
// compiled into the bundle.
//
// Self-hosting? Replace this file (the phase-server helm chart renders it from
// `web.defaultMultiplayerServerUrl` and `web.previewSiteUrl`; the phase-web image
// renders it from PHASE_MULTIPLAYER_SERVER_URL and PHASE_PREVIEW_SITE_URL) — the
// bundle needs no rebuild. Every key is optional, and the app ignores a
// malformed value:
//
//   window.__PHASE_CONFIG__ = {
//     multiplayerServerUrl: "wss://your-host/ws",
//     // Where a release build's "Try Preview" badge points (http or https).
//     previewSiteUrl: "https://preview.your-host/",
//     // Cloud sync against your own Supabase project (both or neither). Its
//     // auth redirect allow-list must include this site's origin.
//     supabaseUrl: "https://your-project.supabase.co",
//     supabaseAnonKey: "sb_publishable_…",
//   };
// commandtable.win's Supabase project (cloud sync, Google sign-in). The
// publishable key is public by design; Row-Level Security guards the data.
window.__PHASE_CONFIG__ = {
  supabaseUrl: "https://qqbnemcntgaycgfyesxg.supabase.co",
  supabaseAnonKey: "sb_publishable_e0mmox7t_Fuelc5ZGI72wA_pdhaWJPW",
};

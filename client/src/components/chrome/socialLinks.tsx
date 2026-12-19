import type { MouseEvent } from "react";

import { openExternal } from "../../services/openExternal";

export const GITHUB_URL = "https://github.com/nickjcherms-debug/Command-Table";

/** Intercept the click so external links open via the platform shell (Tauri /
 *  web) rather than navigating the SPA. */
export function social(url: string) {
  return (e: MouseEvent) => {
    e.preventDefault();
    openExternal(url);
  };
}

import "../src/index.css";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/cinzel";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/cormorant-garamond/latin-700.css";
import "../src/i18n";

import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";

import { useMemberStore, type Member } from "../src/stores/memberStore";

const NICK: Member = { userId: "visual-user", email: "visual@example.com", displayName: "Nick", role: "owner" };

/** Mounts one page for a screenshot, signed in as an owner unless `member` is null. */
export function mountPage(element: ReactElement, opts: { member?: Partial<Member> | null } = {}): void {
  const member = opts.member === null ? null : { ...NICK, ...opts.member };
  useMemberStore.setState({ status: member ? "member" : "signed_out", member });
  createRoot(document.getElementById("root")!).render(<MemoryRouter>{element}</MemoryRouter>);
}

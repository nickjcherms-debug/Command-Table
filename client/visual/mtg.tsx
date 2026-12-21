import { GameShell } from "../src/components/chrome/GameShell";
import { HomeDashboard } from "../src/components/menu/home/HomeDashboard";
import { mountPage } from "./harness";

mountPage(<GameShell><div className="menu-scene relative flex flex-1 flex-col overflow-hidden"><HomeDashboard /></div></GameShell>);

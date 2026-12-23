import { useEffect, useState } from "react";

import { getCatalog, loadOnePieceCards } from "./catalogProvider";

/** The card list for the page; empty until it arrives. */
export function useOnePieceCatalog() {
  const [cards, setCards] = useState(getCatalog);
  useEffect(() => {
    let live = true;
    void loadOnePieceCards().then(() => live && setCards(getCatalog()));
    return () => {
      live = false;
    };
  }, []);
  return cards;
}

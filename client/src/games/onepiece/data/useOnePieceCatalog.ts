import { useEffect, useState } from "react";

import { getCatalog, loadOnePieceCards } from "./catalogProvider";

/** The card list for the page: the demo cards at once, the real list when it arrives. */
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

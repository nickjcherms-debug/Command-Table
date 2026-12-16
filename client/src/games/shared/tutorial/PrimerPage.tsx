import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { BuilderTheme } from "../deckbuilder/types";
import type { PrimerChapter, SampleCardSpec } from "./types";

/**
 * A game's rules primer: a few short chapters (how you win, a turn, reading a
 * card, fighting, words to know), each with an optional made-up sample card
 * and a one-question check. The game supplies the words; this lays them out.
 */
export function PrimerPage({
  theme,
  game,
  chapters,
  backTo,
  guidedTo,
}: {
  theme: BuilderTheme;
  /** The game's name as shown, e.g. "One Piece". */
  game: string;
  chapters: PrimerChapter[];
  /** Where "back" goes (the game's setup page). */
  backTo: string;
  /** Where the guided first game starts. */
  guidedTo: string;
}) {
  const { t } = useTranslation("tutorial");
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const chapter = chapters[index]!;
  const go = (next: number) => {
    setIndex(next);
    setRevealed(false);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="min-h-screen" style={{ background: theme.bg, color: theme.text }}>
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b px-4" style={{ borderColor: theme.border }}>
        <Link to={backTo} className="touch-target text-sm no-underline hover:underline" style={{ color: theme.accent }}>
          ← {t("primer.back")}
        </Link>
        <h1 className={`${theme.headingFont} text-xl`}>{t("primer.title", { game })}</h1>
        <span className="text-xs" style={{ color: theme.muted }}>{t("primer.pageOf", { n: index + 1, total: chapters.length })}</span>
      </header>

      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label={t("primer.chapters")}>
          <ol className="flex gap-2 overflow-x-auto md:flex-col">
            {chapters.map((each, i) => (
              <li key={each.title} className="shrink-0">
                <button
                  type="button"
                  aria-current={i === index ? "page" : undefined}
                  onClick={() => go(i)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 text-left text-sm"
                  style={i === index ? { background: theme.accent, color: theme.onAccent, borderColor: theme.accent } : { borderColor: theme.border }}
                >
                  <span className="tabular-nums">{i + 1}</span>
                  <span>{each.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <article className="flex min-w-0 flex-col gap-4">
          <h2 className={`${theme.headingFont} text-3xl`} style={{ color: theme.accent }}>{chapter.title}</h2>
          {chapter.body.map((paragraph) => (
            <p key={paragraph} className="max-w-prose text-base leading-relaxed">{paragraph}</p>
          ))}

          {chapter.sample && <SampleCard theme={theme} sample={chapter.sample} />}

          {chapter.tryIt && (
            <section aria-label={t("primer.tryIt")} className="rounded-xl border p-4" style={{ borderColor: theme.accent, background: theme.panel }}>
              <h3 className="text-xs uppercase tracking-wide" style={{ color: theme.accent }}>{t("primer.tryIt")}</h3>
              <p className="mt-1">{chapter.tryIt.question}</p>
              {revealed ? (
                <p className="mt-2 font-semibold" role="status">{chapter.tryIt.answer}</p>
              ) : (
                <button type="button" onClick={() => setRevealed(true)} className="mt-2 min-h-11 rounded border px-3 text-sm" style={{ borderColor: theme.accent, color: theme.accent }}>
                  {t("primer.showAnswer")}
                </button>
              )}
            </section>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {index > 0 ? (
              <button type="button" onClick={() => go(index - 1)} className="min-h-11 rounded border px-3 text-sm" style={{ borderColor: theme.border }}>
                ← {chapters[index - 1]!.title}
              </button>
            ) : (
              <span />
            )}
            {index < chapters.length - 1 ? (
              <button type="button" onClick={() => go(index + 1)} className="min-h-11 rounded px-4 text-sm font-semibold" style={{ background: theme.accent, color: theme.onAccent }}>
                {t("primer.nextChapter", { title: chapters[index + 1]!.title })} →
              </button>
            ) : (
              <Link to={guidedTo} className="flex min-h-11 items-center rounded px-4 text-sm font-semibold no-underline" style={{ background: theme.accent, color: theme.onAccent }}>
                {t("primer.playGuided")} →
              </Link>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}

/** A made-up card with its four corners filled in, and a legend for each corner. */
function SampleCard({ theme, sample }: { theme: BuilderTheme; sample: SampleCardSpec }) {
  const corner = (value: string | undefined, place: string) =>
    value ? (
      <span className={`absolute ${place} flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-sm font-bold`} style={{ background: theme.accent, color: theme.onAccent }}>
        {value}
      </span>
    ) : null;
  return (
    <figure className="flex flex-wrap gap-5">
      <div className="relative flex aspect-[5/7] w-[200px] shrink-0 flex-col justify-end gap-1 rounded-xl border-2 p-4 pt-12" style={{ borderColor: theme.accent, background: theme.panel }}>
        {corner(sample.corners.topLeft, "left-2 top-2")}
        {corner(sample.corners.topRight, "right-2 top-2")}
        <span className={`${theme.headingFont} text-lg leading-tight`}>{sample.name}</span>
        <span className="text-xs" style={{ color: theme.muted }}>{sample.typeLine}</span>
        <span className="mb-8 text-xs leading-snug">{sample.text}</span>
        {corner(sample.corners.bottomLeft, "bottom-2 left-2")}
        {corner(sample.corners.bottomRight, "bottom-2 right-2")}
      </div>
      <figcaption className="flex min-w-[220px] flex-1 flex-col gap-2">
        <dl className="flex flex-col gap-2">
          {sample.legend.map((item) => (
            <div key={item.where + item.name}>
              <dt className="text-sm font-semibold" style={{ color: theme.accent }}>
                {item.where} · {item.name}
              </dt>
              <dd className="text-sm">{item.text}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs" style={{ color: theme.muted }}>{sample.note}</p>
      </figcaption>
    </figure>
  );
}

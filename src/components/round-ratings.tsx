"use client";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { publicRoundRatings } from "@/lib/ratings";
import { PlayerRatings } from "./player-ratings";
import styles from "./round-ratings.module.css";
export function RoundRatings({
  data,
  slug,
}: {
  data: Awaited<ReturnType<typeof publicRoundRatings>>;
  slug: string;
}) {
  const tr = useAppTranslations();
  const [selected, setSelected] = useState("");
  const current =
    data.find((r) => `${r.roundId}/${r.groupKey}` === selected) ?? data[0];
  if (!current) return null;
  const coverage = tr(
    "{value0} of {value1} published fixtures have rating data.",
    {
      value0: current.ratedFixtures,
      value1: current.publishedFixtures,
    },
  );
  return (
    <section
      className={`panel ${styles.section}`}
      aria-label={tr("Round YumuRating")}
    >
      <h2>{tr("Round YumuRating")}</h2>
      <div className={styles.overview}>
        <label className={`field ${styles.scope}`}>
          <span>{tr("Competition round")}</span>
          <select
            value={`${current.roundId}/${current.groupKey}`}
            onChange={(e) => setSelected(e.target.value)}
          >
            {data.map((r) => (
              <option
                key={`${r.roundId}/${r.groupKey}`}
                value={`${r.roundId}/${r.groupKey}`}
              >
                {r.stage === "group" ? tr("Group Stage") : tr("Knockout Stage")}{" "}
                · {r.roundName} · {r.groupName || tr("All groups")}
              </option>
            ))}
          </select>
        </label>
        <div
          className={styles.coverage}
          role="status"
          data-complete={current.complete}
        >
          <div className={styles.coverageHeader}>
            <span className="small">{tr("Rating coverage")}</span>
            <span className="sr-only">{coverage}</span>
            <strong aria-hidden="true">
              {current.ratedFixtures} / {current.publishedFixtures}
            </strong>
          </div>
          {current.publishedFixtures > 0 && (
            <progress
              value={current.ratedFixtures}
              max={current.publishedFixtures}
              aria-hidden="true"
            />
          )}
          <p className="muted small">
            {current.complete
              ? tr("All fixtures in this scope have approved rating data.")
              : tr(
                  "Provisional: this round has incomplete or unavailable rating data.",
                )}
          </p>
        </div>
      </div>
      <PlayerRatings report={current.report} slug={slug} inRound />
    </section>
  );
}

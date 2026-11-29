import type { AnimationEvent, CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { PlayerCompetitionRecord } from "@/lib/player-competition-model";
import type { PersonalMapRecord } from "@/lib/player-map-performance";
import { accentForScore, averageOf } from "@/lib/panel-accent";
import accentStyles from "./panel-accent.module.css";
import styles from "./player-match-stats.module.css";
import { useAnimatedNumber } from "./use-animated-number";

function bubbleAppearance(random: () => number): Record<`--${string}`, string> {
  const drift = (random() - 0.5) * 24;
  return {
    "--bubble-x": `${2 + random() * 96}%`,
    "--bubble-size": `${(3 + random() * 6).toFixed(2)}px`,
    "--bubble-opacity": (0.16 + random() * 0.22).toFixed(3),
    "--bubble-drift-start": `${(-drift * 0.4).toFixed(2)}px`,
    "--bubble-drift-mid": `${((random() - 0.5) * 16).toFixed(2)}px`,
    "--bubble-drift-end": `${drift.toFixed(2)}px`,
  };
}

// Seed the first frame so server/client markup agrees. Subsequent trips get
// fresh random appearances while invisible below the bar.
function createBubbles(seed: number): CSSProperties[] {
  let state = seed;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  return Array.from({ length: 18 }, () => {
    const duration = 7 + random() * 7;
    return {
      ...bubbleAppearance(random),
      animationDuration: `${duration.toFixed(3)}s`,
      animationDelay: `${(-random() * duration).toFixed(3)}s`,
    } as CSSProperties;
  });
}

function renewBubble(event: AnimationEvent<HTMLSpanElement>) {
  // Keep the timing stable to avoid jumping into the middle of a new cycle.
  for (const [property, value] of Object.entries(bubbleAppearance(Math.random))) {
    event.currentTarget.style.setProperty(property, value);
  }
}

const matchBubbles = createBubbles(48271);
const mapBubbles = createBubbles(92717);

function percent(wins: number, losses: number) {
  const total = wins + losses;
  return total > 0 ? Math.round((wins / total) * 100) : null;
}

function MatchBar({
  wins,
  losses,
  rate,
  winLabel,
  lossLabel,
  bubbles,
}: {
  wins: number;
  losses: number;
  rate: number | null;
  winLabel: string;
  lossLabel: string;
  bubbles: CSSProperties[];
}) {
  const total = wins + losses;
  const targetShare = total > 0 ? (wins / total) * 100 : 50;
  const share = useAnimatedNumber(targetShare);
  const value = rate === null ? "—" : `${Math.round(share)}%`;
  const finalValue = rate === null ? "—" : `${rate}%`;
  return (
    <div
      className={styles.bar}
      style={{ "--win-share": `${share}%` } as CSSProperties}
      role="img"
      aria-label={`${winLabel} ${wins}, ${lossLabel} ${losses}, ${finalValue}`}
    >
      <span className={`${styles.fill} ${styles.winFill}`} aria-hidden="true" />
      <span
        className={`${styles.fill} ${styles.lossFill}`}
        aria-hidden="true"
      />
      <span className={styles.bubbles} aria-hidden="true">
        {bubbles.map((style, index) => (
          <span
            className={styles.bubble}
            style={style}
            key={index}
            onAnimationIteration={renewBubble}
          />
        ))}
      </span>
      {wins > 0 && losses > 0 ? (
        <span className={styles.seam} aria-hidden="true">
          <span className={styles.spark} />
          <span className={styles.spark} />
          <span className={styles.spark} />
          <span className={styles.spark} />
        </span>
      ) : null}
      <span className={`${styles.edge} ${styles.edgeStart}`}>
        <small>{winLabel}</small>
        <strong>{wins}</strong>
      </span>
      <span className={styles.rate}>{value}</span>
      <span className={`${styles.edge} ${styles.edgeEnd}`}>
        <small>{lossLabel}</small>
        <strong>{losses}</strong>
      </span>
    </div>
  );
}

export function PlayerMatchStats({
  record,
  maps,
}: {
  record: PlayerCompetitionRecord;
  maps: PersonalMapRecord | null;
}) {
  const tr = useAppTranslations();
  const matchRate =
    record.winRate === null ? null : Math.round(record.winRate * 100);
  const mapRate = maps ? percent(maps.mapsWon, maps.mapsLost) : null;
  const mapWinRate =
    maps && maps.mapsWon + maps.mapsLost > 0
      ? maps.mapsWon / (maps.mapsWon + maps.mapsLost)
      : null;
  const accent = accentForScore(averageOf([record.winRate, mapWinRate]));
  return (
    <div
      className={`panel ${styles.card} ${accent ? accentStyles.border : ""}`}
      style={accent}
    >
      <div className={styles.sections}>
        <div className={styles.bars}>
          <MatchBar
            wins={record.wins}
            losses={record.losses}
            rate={matchRate}
            winLabel={tr("Win rounds")}
            lossLabel={tr("Loss rounds")}
            bubbles={matchBubbles}
          />
          <MatchBar
            wins={maps?.mapsWon ?? 0}
            losses={maps?.mapsLost ?? 0}
            rate={mapRate}
            winLabel={tr("Win scores")}
            lossLabel={tr("Lose scores")}
            bubbles={mapBubbles}
          />
        </div>
        <dl className={styles.list}>
          <div>
            <dt>{tr("Longest win streak")}</dt>
            <dd>{record.longestWinStreak}</dd>
          </div>
          <div>
            <dt>{tr("Forfeits")}</dt>
            <dd>{record.forfeits}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

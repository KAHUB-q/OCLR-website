"use client";

import Link from "next/link";
import { appearanceLabel } from "@/i18n/appearance";
import { useAppTranslations } from "@/i18n/shared";
import { seasonAppearanceFor } from "@/lib/player-timeline";
import type { PlayerLineageSummary } from "@/lib/player-lineage-model";
import { Avatar } from "./avatar";
import { InfoHint } from "./info-hint";
import appearanceStyles from "./player-mappool-appearances.module.css";
import relationshipStyles from "./player-relationships.module.css";
import styles from "./player-lineage.module.css";

function AffinityBar({ score, maximum }: { score: number; maximum: number }) {
  return (
    <div
      className={`${appearanceStyles.track} ${styles.track}`}
      aria-hidden="true"
    >
      <span style={{ width: `${(score / maximum) * 100}%` }} />
    </div>
  );
}

export function PlayerLineage({ record }: { record: PlayerLineageSummary }) {
  const tr = useAppTranslations();
  const seasonTitle = (team: PlayerLineageSummary["teams"][number]) => {
    const appearance = seasonAppearanceFor(team.season);
    return appearance ? appearanceLabel(appearance, tr) : team.editionName;
  };
  const percentage = new Intl.NumberFormat(tr.locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  const maximumTeam = Math.max(0.3, ...record.teams.map((team) => team.score));
  const maximumPartner = Math.max(
    0.5,
    ...record.partners.map((person) => person.score),
  );
  return (
    <section className={styles.lineage} aria-labelledby="player-lineage">
      <div className={`section-title ${relationshipStyles.heading}`}>
        <h2 id="player-lineage">{tr("Bloodline")}</h2>
        <InfoHint label={tr("Explanation")}>
          <span className={styles.explanation}>
            {tr(
              "Lineage follows shared roster history, higher Tiers and recurring cores across temporary teams. Affinity scores express roster connections, not probabilities; each ranking shows up to five results.",
            )}
          </span>
          <span className={styles.explanation}>
            {tr(
              "Only published playing rosters count. Captains have weight 1. Missing Tiers follow public roster order, skipping the captain, from T1 downward; authoritative Tiers are preserved. Tiers are normalized within each season from 0.9 for Tier 1 to 0.4 for the lowest Tier. Older numeric seasons retain 85% weight per season.",
            )}
          </span>
          <span className={styles.explanation}>
            {tr(
              "Partner affinity sums the product of both players' role weights for each shared roster, with season decay. Repeated pairs receive a multiplier of 1 + 0.5 × (1 − 1 / shared rosters). Three-player cores need at least two distinct rosters before receiving a bonus.",
            )}
          </span>
          <span className={styles.explanation}>
            {tr(
              "Teams are compared using the Tier-weighted average affinity of their members, plus a recurring-core bonus. Unrelated members remain in the average, and core bonuses are normalized by roster size. Team names and match scores do not affect lineage.",
            )}
          </span>
          <span className={styles.explanation}>
            {tr(
              "Selecting a season compares its teams using public history up to that season. Undated history has no decay and is excluded from numeric-season views; selecting an undated edition uses that edition alone.",
            )}
          </span>
        </InfoHint>
      </div>
      <div className={styles.content}>
        <div className={relationshipStyles.cards}>
          <section
            className={`panel ${appearanceStyles.section} ${styles.card}`}
            aria-labelledby="lineage-teams"
          >
            <h4 id="lineage-teams" className={appearanceStyles.sectionTitle}>
              {tr("Closest teams")}
            </h4>
            {record.teams.length ? (
              <ol className={`${appearanceStyles.list} ${styles.list}`}>
                {record.teams.map((team) => (
                  <li key={`${team.editionSlug}:${team.id}`}>
                    <Link
                      prefetch={false}
                      href={`/tournaments/${team.editionSlug}/teams/${team.id}`}
                      className={styles.teamRow}
                    >
                      <div className={appearanceStyles.head}>
                        <span className={styles.teamHeading}>
                          <span className={relationshipStyles.name}>
                            {team.name}
                          </span>
                          <span className={styles.season}>
                            {seasonTitle(team)}
                          </span>
                        </span>
                        <span
                          className={appearanceStyles.value}
                          title={tr("Affinity score")}
                        >
                          {percentage.format(team.score)}
                        </span>
                      </div>
                      <AffinityBar score={team.score} maximum={maximumTeam} />
                      <span className={styles.meta}>
                        {tr("{count} connected players", {
                          count: team.relatedPlayers,
                        })}
                        {" · "}
                        {team.core.map((member) => member.username).join(" / ")}
                        {team.recurringGroups > 0 && (
                          <>
                            {" "}
                            ·{" "}
                            {tr("{count} recurring cores", {
                              count: team.recurringGroups,
                            })}
                          </>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={appearanceStyles.empty}>
                {tr("No public roster connections yet.")}
              </p>
            )}
          </section>
          <section
            className={`panel ${appearanceStyles.section} ${styles.card}`}
            aria-labelledby="lineage-partners"
          >
            <h4 id="lineage-partners" className={appearanceStyles.sectionTitle}>
              {tr("Core partners")}
            </h4>
            {record.partners.length ? (
              <ol className={`${appearanceStyles.list} ${styles.list}`}>
                {record.partners.map((person) => (
                  <li key={person.osuId}>
                    <Link
                      prefetch={false}
                      href={`/players/${person.osuId}`}
                      className={`${relationshipStyles.row} ${styles.partnerRow}`}
                    >
                      <Avatar osuId={person.osuId} username={person.username} />
                      <div className={relationshipStyles.content}>
                        <div className={appearanceStyles.head}>
                          <span className={relationshipStyles.name}>
                            {person.username}
                          </span>
                          <span
                            className={appearanceStyles.value}
                            title={tr("Affinity score")}
                          >
                            {percentage.format(person.score)}
                          </span>
                        </div>
                        <AffinityBar
                          score={person.score}
                          maximum={maximumPartner}
                        />
                        <span className={styles.meta}>
                          {tr("{count} shared rosters", {
                            count: person.sharedTeams,
                          })}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={appearanceStyles.empty}>
                {tr("No public roster connections yet.")}
              </p>
            )}
          </section>
        </div>
        {record.groups.length > 0 && (
          <section aria-labelledby="lineage-cores">
            <h4 id="lineage-cores" className={appearanceStyles.sectionTitle}>
              {tr("Recurring three-player cores")}
            </h4>
            <p className={styles.meta}>
              {tr("Each core includes this player and the two partners shown.")}
            </p>
            <ul className={styles.groups}>
              {record.groups.map((group) => (
                <li key={group.members.map((member) => member.osuId).join(":")}>
                  <span className={styles.members}>
                    {group.members.map((member) => (
                      <Link
                        key={member.osuId}
                        prefetch={false}
                        href={`/players/${member.osuId}`}
                      >
                        {member.username}
                      </Link>
                    ))}
                  </span>
                  <span className={styles.meta}>
                    {tr("{count} shared rosters", { count: group.sharedTeams })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {record.undated && (
          <p className={styles.meta}>
            {tr(
              "Some roster history has no numeric season and is included without time decay.",
            )}
          </p>
        )}
        {record.unavailable && (
          <p className={styles.meta}>
            {tr(
              "Some public rosters are temporarily unavailable; lineage may be incomplete.",
            )}
          </p>
        )}
      </div>
    </section>
  );
}

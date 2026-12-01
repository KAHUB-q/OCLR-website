"use client";

import { Fragment, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { ExplicitReadData } from "@/lib/explicit-read-contracts";
import { DiscordIcon } from "./discord-icon";
import { TeamAvatar } from "./team-avatar";
import { Avatar } from "./avatar";
import { TeamEditor } from "./team-editor";
import { TeamCoachManager } from "./team-coach-manager";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./team-workspace.module.css";

type Teams = ExplicitReadData<"staffTeams">;
type Group = { id: string; name: string; tone: number; teamIds: string[] };

function captainName(team: Teams["teams"][number]) {
  return (
    team.members.find((member) => member.osuId === team.captainId)?.username ??
    String(team.captainId)
  );
}

export function TeamDirectory({
  data,
  edition,
  groups,
  discordBindings,
}: {
  data: Teams;
  edition: string;
  groups: Group[];
  discordBindings?: Record<string, string> | null;
}) {
  const tr = useAppTranslations();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [compact, setCompact] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const byTeam = new Map<string, Group[]>();
  for (const group of groups) {
    for (const id of group.teamIds) {
      byTeam.set(id, [...(byTeam.get(id) ?? []), group]);
    }
  }
  const unassigned = data.teams.filter((team) => !byTeam.has(team.id)).length;
  const published = data.teams.filter((team) => team.identityPublished).length;
  const search = query.trim().toLocaleLowerCase();
  const activeFilter =
    filter === "unassigned" || groups.some((group) => group.id === filter)
      ? filter
      : "all";
  const filtered = data.teams.filter((team) => {
    const assigned = byTeam.get(team.id) ?? [];
    const matchesGroup =
      activeFilter === "all" ||
      (activeFilter === "unassigned"
        ? !assigned.length
        : assigned.some((group) => group.id === activeFilter));
    return (
      matchesGroup &&
      [team.name, captainName(team), String(team.captainId)].some((value) =>
        value.toLocaleLowerCase().includes(search),
      )
    );
  });
  const filters = [
    {
      id: "all",
      name: tr("All teams"),
      count: data.teams.length,
      tone: undefined,
    },
    ...groups.map((group) => ({
      ...group,
      count: data.teams.filter((team) => group.teamIds.includes(team.id))
        .length,
    })),
    ...(groups.length
      ? [
          {
            id: "unassigned",
            name: tr("Unassigned teams"),
            count: unassigned,
            tone: undefined,
          },
        ]
      : []),
  ];
  return (
    <section className={styles.directory} data-compact={compact}>
      <div className={styles.toolbar}>
        <div className={styles.overview}>
          <h2>
            {tr("Team list")} <span>{data.teams.length}</span>
          </h2>
          <span className={styles.status} data-public="true">
            {tr("Published")} <b>{published}</b>
          </span>
          {groups.length > 0 && (
            <span className={styles.status}>
              {tr("Unassigned teams")} <b>{unassigned}</b>
            </span>
          )}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="secondary"
            aria-pressed={compact}
            onClick={() => setCompact(!compact)}
          >
            {tr("Compact view")}
          </button>
          {published < data.teams.length && (
            <ConfirmMutation
              loadingFeedback="button"
              label={tr("Publish all team identities")}
              title={tr("Publish all team identities?")}
              description={tr(
                "Each team’s captain must already be public. Rosters require separate approval.",
              )}
              url={`/api/admin/tournaments/${edition}/teams`}
              payload={{
                command: { action: "publish_all_identities" },
                expectedVersion: data.version,
                confirmed: true,
              }}
            />
          )}
        </div>
      </div>
      <div className={styles.searchBar}>
        <input
          type="search"
          aria-label={tr("Search teams or captains")}
          placeholder={tr("Search teams or captains")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {groups.length > 0 && (
          <div
            className={styles.filters}
            role="group"
            aria-label={tr("Team groups")}
          >
            {filters.map((group) => (
              <button
                key={group.id}
                type="button"
                aria-pressed={activeFilter === group.id}
                data-group-tone={group.tone}
                onClick={() => setFilter(group.id)}
              >
                {group.tone !== undefined && (
                  <i className="group-swatch" aria-hidden="true" />
                )}
                {group.name}
                <b>{group.count}</b>
              </button>
            ))}
          </div>
        )}
      </div>
      <table
        role="table"
        aria-label={tr("Team management")}
        className={styles.table}
      >
        <thead role="rowgroup">
          <tr role="row">
            {[
              tr("Team"),
              tr("Group"),
              tr("Captain"),
              tr("Roster"),
              tr("Actions"),
            ].map((label) => (
              <th role="columnheader" scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {filtered.map((t) => {
            const captain = captainName(t);
            const discordUid = discordBindings?.[t.captainId];
            const isOpen = expanded === t.id;
            const assigned = byTeam.get(t.id) ?? [];
            return (
              <Fragment key={t.id}>
                <tr role="row" className={styles.teamRow}>
                  <td role="cell" className={styles.identity}>
                    <div>
                      <TeamAvatar team={t} />
                      <div>
                        <strong>{t.name}</strong>
                        <small
                          className={styles.status}
                          data-public={t.identityPublished}
                        >
                          {t.identityPublished
                            ? tr("Published")
                            : tr("Unpublished")}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td role="cell" className={styles.groupCell}>
                    {assigned.length ? (
                      assigned.map((group) => (
                        <span
                          key={group.id}
                          className="team-directory-group"
                          data-group-tone={group.tone}
                        >
                          {group.name}
                        </span>
                      ))
                    ) : (
                      <span className="muted">{tr("Unassigned")}</span>
                    )}
                  </td>
                  <td role="cell" className={styles.person}>
                    <div className={styles.captainLinks}>
                      <a href={`https://osu.ppy.sh/users/${t.captainId}`}>
                        <Avatar osuId={t.captainId} username={captain} />
                        <span>
                          <small>{tr("Captain")}</small>
                          {captain}
                        </span>
                      </a>
                      {discordUid && (
                        <a
                          className={styles.discordLink}
                          href={`https://discord.com/users/${discordUid}`}
                          aria-label={`Discord · ${captain}`}
                          title={`Discord · ${captain}`}
                          rel="noreferrer"
                        >
                          <DiscordIcon />
                        </a>
                      )}
                    </div>
                  </td>
                  <td role="cell" className={styles.roster}>
                    <strong>
                      {t.members.length}
                      {t.capacity ? ` / ${t.capacity}` : ""}
                    </strong>
                    <small>
                      {t.rosterPublished
                        ? tr("Published roster")
                        : t.finalizedAt
                          ? tr("finalized")
                          : tr("not finalized")}
                    </small>
                  </td>
                  <td role="cell" className={styles.rowActions}>
                    <div className={styles.actions}>
                      <TeamEditor
                        key={data.version}
                        slug={edition}
                        version={data.version}
                        team={t}
                        captainDiscordUid={
                          discordBindings ? (discordUid ?? "") : undefined
                        }
                      />
                      <button
                        type="button"
                        className="secondary"
                        aria-expanded={isOpen}
                        aria-controls={`team-details-${t.id}`}
                        onClick={() => setExpanded(isOpen ? null : t.id)}
                      >
                        {tr("Details")}{" "}
                        <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
                      </button>
                    </div>
                  </td>
                </tr>
                <tr
                  role="row"
                  hidden={!isOpen}
                  id={`team-details-${t.id}`}
                  className={styles.detailRow}
                >
                  <td role="cell" colSpan={5}>
                    <div className={styles.details}>
                      <section>
                        <h3>{tr("Members")}</h3>
                        <ul className={styles.members}>
                          {t.members.map((member) => (
                            <li key={member.osuId}>
                              <a
                                href={`https://osu.ppy.sh/users/${member.osuId}`}
                              >
                                {member.username} <small>#{member.osuId}</small>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </section>
                      {data.coachesEnabled !== false && (
                        <TeamCoachManager
                          slug={edition}
                          version={data.version}
                          teamId={t.id}
                          coaches={t.coaches}
                        />
                      )}
                      <div className={styles.actions}>
                        <ConfirmMutation
                          loadingFeedback="button"
                          label={
                            t.identityPublished
                              ? tr("Hide team identity")
                              : tr("Publish team identity")
                          }
                          title={tr("Change public team visibility?")}
                          description={tr(
                            "Only publish identities approved by the organizers. Rosters remain hidden until finalized and approved separately.",
                          )}
                          url={`/api/admin/tournaments/${edition}/teams`}
                          payload={{
                            command: {
                              action: "publish",
                              teamId: t.id,
                              identityPublished: !t.identityPublished,
                              rosterPublished: false,
                            },
                            expectedVersion: data.version,
                            confirmed: true,
                          }}
                        />
                        {t.finalizedAt && t.identityPublished && (
                          <ConfirmMutation
                            loadingFeedback="button"
                            label={
                              t.rosterPublished
                                ? tr("Hide roster")
                                : tr("Publish finalized roster")
                            }
                            title={tr("Change public roster visibility?")}
                            description={tr(
                              "This releases the finalized players’ and coaches’ osu! IDs and display names. Verify organizer approval.",
                            )}
                            url={`/api/admin/tournaments/${edition}/teams`}
                            payload={{
                              command: {
                                action: "publish",
                                teamId: t.id,
                                identityPublished: true,
                                rosterPublished: !t.rosterPublished,
                              },
                              expectedVersion: data.version,
                              confirmed: true,
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!filtered.length && (
        <p className={styles.empty} role="status">
          {data.teams.length ? tr("No matching teams.") : tr("No teams yet")}
        </p>
      )}
    </section>
  );
}

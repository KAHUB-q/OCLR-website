import Link from "next/link";
import type { AppTranslator } from "@/i18n/translate";
import { createUtcOffsetFormatter } from "@/lib/edition-time";
import { formatDate } from "@/lib/editions";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { fixtureSlot } from "@/lib/fixture-views";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import type { StreamingWorkspace } from "@/lib/streaming-workspace";
import type { staffTeams } from "@/lib/team-reads";
import styles from "./tournament-dashboard-summary.module.css";

type Fixture = FixtureWorkspace["fixtures"][number];
type Stream = StreamingWorkspace["fixtures"][number];

function sourceLabel(
  source: string,
  outcome: string | null,
  tr: AppTranslator,
) {
  return outcome === "loser"
    ? tr("Loser of {value0}", { value0: source })
    : tr("Winner of {value0}", { value0: source });
}

function fixtureTeam(
  workspace: FixtureWorkspace,
  match: Fixture,
  side: "home" | "away",
  tr: AppTranslator,
) {
  const slot = fixtureSlot(workspace, match, side);
  if (slot.teamId) return slot.label;
  if (slot.sourceMatchId) {
    const source = workspace.fixtures.find((f) => f.id === slot.sourceMatchId);
    if (source) return sourceLabel(source.label, slot.kind, tr);
  }
  return match.groupSeeds?.[side] ? slot.label : tr("Team TBD");
}

function streamTeam(slot: Stream["home"], tr: AppTranslator) {
  return (
    slot.name ??
    (slot.source ? sourceLabel(slot.source, slot.outcome, tr) : tr("Team TBD"))
  );
}

function scheduledMatches<
  T extends { status: string; scheduledAt: Date | string | null },
>(rows: T[], now: number) {
  return rows
    .flatMap((row) => {
      if (row.status !== "scheduled" || !row.scheduledAt) return [];
      const at = new Date(row.scheduledAt);
      return at.getTime() >= now ? [{ row, at }] : [];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function TournamentDashboardSummary({
  base,
  teams,
  pools,
  fixtures,
  streams,
  canReviewResults,
  timeZone,
  tr,
  now,
}: {
  base: string;
  teams:
    | Pick<
        Awaited<ReturnType<typeof staffTeams>>["teams"][number],
        "id" | "name" | "identityPublished"
      >[]
    | null;
  pools: MappoolWorkspace | null;
  fixtures: FixtureWorkspace | null;
  streams: StreamingWorkspace | null;
  canReviewResults: boolean;
  timeZone: string;
  tr: AppTranslator;
  now: number;
}) {
  if (!teams && !pools && !fixtures && !streams) return null;
  const fixtureTimes = scheduledMatches(
    fixtures?.fixtures.filter((f) => f.result?.state !== "approved") ?? [],
    now,
  );
  const upcoming = fixtures
    ? fixtureTimes.slice(0, 4).map(({ row, at }) => ({
        id: row.id,
        label: row.label,
        at,
        round: fixtures.rounds.find(({ round }) => round.id === row.roundId)
          ?.round.name,
        home: fixtureTeam(fixtures, row, "home", tr),
        away: fixtureTeam(fixtures, row, "away", tr),
      }))
    : scheduledMatches(streams?.fixtures.filter((f) => !f.completed) ?? [], now)
        .slice(0, 4)
        .map(({ row, at }) => ({
          id: row.id,
          label: row.label,
          at,
          round: row.roundName,
          home: streamTeam(row.home, tr),
          away: streamTeam(row.away, tr),
        }));
  const [next, ...following] = upcoming;
  const nextFixture = fixtureTimes[0]?.row;
  const nextRound = fixtures?.rounds.find(
    ({ round }) => round.id === nextFixture?.roundId,
  );
  const nextGroup =
    nextRound?.stage === "group" && nextFixture
      ? fixtures?.stages
          .find((stage) => stage.id === nextRound.round.stageId)
          ?.groupConfiguration?.groups.find(
            (group) =>
              nextFixture.homeTeamId &&
              nextFixture.awayTeamId &&
              group.teamIds.includes(nextFixture.homeTeamId) &&
              group.teamIds.includes(nextFixture.awayTeamId),
          )?.name
      : undefined;
  const nextPool = nextFixture?.mappoolId
    ? (pools?.pools.find((p) => p.id === nextFixture.mappoolId) ??
      fixtures?.pools.find((p) => p.id === nextFixture.mappoolId))
    : null;
  const formatOffset = createUtcOffsetFormatter(timeZone);
  const offsets = new Set(following.map(({ at }) => formatOffset(at)));
  const shortDate = new Intl.DateTimeFormat(tr.locale, {
    timeZone,
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const tasks = [];
  if (fixtures && canReviewResults) {
    tasks.push({
      title: tr("Results to review"),
      matches: fixtures.fixtures
        .filter((f) => f.result?.state === "submitted")
        .map((f) => ({
          fixture: f,
          href: `${base}/matches/${f.id}`,
          date: null,
        })),
    });
  }
  if (fixtures?.canManage) {
    const weekEnd = now + 7 * 24 * 60 * 60 * 1000;
    tasks.push({
      title: tr("Referee needed in the next 7 days"),
      matches: fixtureTimes
        .filter(
          ({ row, at }) => !row.refereeIds.length && at.getTime() < weekEnd,
        )
        .map(({ row, at }) => ({
          fixture: row,
          href: `${base}/matches#match-${row.id}`,
          date: at,
        })),
    });
  }
  const publishedPools = pools?.pools.filter((p) => p.publishedAt).length ?? 0;
  return (
    <div className={styles.summary}>
      {(fixtures || streams) && (
        <div className={styles.board}>
          <section
            className={`${styles.box} ${styles.next}`}
            id="next"
            aria-labelledby="dashboard-next-title"
          >
            <div className={styles.top}>
              <h2 id="dashboard-next-title">{tr("Next match")}</h2>
              {next && (
                <time className={styles.date} dateTime={next.at.toISOString()}>
                  {formatDate(next.at, timeZone, tr.locale)}
                </time>
              )}
            </div>
            {next ? (
              <>
                <p className={styles.eyebrow}>
                  {next.round &&
                    next.round !== next.label &&
                    `${next.round} · `}
                  {nextGroup &&
                    nextGroup !== next.round &&
                    next.label !== nextGroup &&
                    !next.label.startsWith(`${nextGroup} · `) &&
                    `${nextGroup} · `}
                  {next.label}
                </p>
                <Link
                  href={`${base}/matches/${next.id}`}
                  className={styles.match}
                >
                  <span>{next.home}</span>{" "}
                  <span className={styles.vs}>{tr("vs")}</span>{" "}
                  <span>{next.away}</span>
                </Link>
                {nextFixture && (
                  <dl>
                    <div>
                      <dt>{tr("Referees")}</dt>
                      <dd>
                        {nextFixture.referees
                          .map((r) => r.username)
                          .join(", ") || tr("Unassigned")}
                      </dd>
                    </div>
                    {(nextPool || !nextFixture.mappoolId) && (
                      <div>
                        <dt>{tr("Associated mappool")}</dt>
                        <dd>{nextPool?.name ?? tr("None")}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </>
            ) : (
              <p className="muted">{tr("No upcoming matches scheduled.")}</p>
            )}
          </section>
          {fixtures && tasks.length > 0 && (
            <section
              className={`${styles.box} ${styles.tasks}`}
              id="tasks"
              aria-labelledby="dashboard-tasks-title"
            >
              <div className={styles.top}>
                <h2 id="dashboard-tasks-title">{tr("Action items")}</h2>
                <span className={styles.caption}>
                  {tr("{count, plural, one {# task} other {# tasks}}", {
                    count: tasks.reduce(
                      (total, task) => total + task.matches.length,
                      0,
                    ),
                  })}
                </span>
              </div>
              {tasks.map(({ title, matches }) =>
                matches.length ? (
                  <details
                    className={styles.task}
                    key={title}
                    open={matches.length <= 3}
                  >
                    <summary>
                      {title}
                      <b>{matches.length}</b>
                    </summary>
                    <ul>
                      {matches.map(({ fixture, href, date }) => (
                        <li key={fixture.id}>
                          <Link href={href}>
                            {date && (
                              <>
                                <time dateTime={date.toISOString()}>
                                  {shortDate.format(date)}
                                </time>
                                {" · "}
                              </>
                            )}
                            {fixture.label} ·{" "}
                            {fixtureTeam(fixtures, fixture, "home", tr)}{" "}
                            {tr("vs")}{" "}
                            {fixtureTeam(fixtures, fixture, "away", tr)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <div className={styles.task} key={title}>
                    <span>{title}</span>
                    <b>0</b>
                  </div>
                ),
              )}
            </section>
          )}
          {next && (
            <section
              className={`${styles.box} ${styles.schedule}`}
              id="schedule"
              aria-labelledby="dashboard-schedule-title"
            >
              <div className={styles.top}>
                <h2 id="dashboard-schedule-title">{tr("Upcoming schedule")}</h2>
                {offsets.size === 1 && (
                  <span className={styles.caption}>
                    {formatOffset(following[0].at)}
                  </span>
                )}
              </div>
              {following.length ? (
                <ul>
                  {following.map((match) => (
                    <li key={match.id} className={styles.row}>
                      <time dateTime={match.at.toISOString()}>
                        {offsets.size > 1
                          ? formatDate(match.at, timeZone, tr.locale)
                          : shortDate.format(match.at)}
                      </time>
                      <Link href={`${base}/matches/${match.id}`}>
                        {match.home} {tr("vs")} {match.away}
                      </Link>
                      <small>{match.label}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{tr("No further matches scheduled.")}</p>
              )}
            </section>
          )}
        </div>
      )}
      {(pools || teams) && (
        <section
          className={styles.resources}
          id="resources"
          aria-labelledby="dashboard-resources-title"
        >
          <h2 id="dashboard-resources-title">{tr("Tournament resources")}</h2>
          <div className={styles.resgrid}>
            {pools && (
              <Link className={styles.box} href={`${base}/mappools`}>
                <div className={styles.top}>
                  <h3>{tr("Mappools")}</h3>
                  <b>{pools.pools.length}</b>
                </div>
                <p>
                  {tr("{count} published", { count: publishedPools })} ·{" "}
                  {tr("{count, plural, one {# draft} other {# drafts}}", {
                    count: pools.pools.length - publishedPools,
                  })}
                </p>
              </Link>
            )}
            {teams && (
              <Link className={styles.box} href={`${base}/teams`}>
                <div className={styles.top}>
                  <h3>{tr("Teams")}</h3>
                  <b>{teams.length}</b>
                </div>
                <p>
                  {tr("{count} published", {
                    count: teams.filter((team) => team.identityPublished)
                      .length,
                  })}
                </p>
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

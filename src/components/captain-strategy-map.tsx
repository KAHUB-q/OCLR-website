import { useId, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { beatmapLinks } from "@/lib/beatmap-links";
import {
  canPlayStrategyEx,
  captainStrategyMapNoteLimit,
  type CaptainStrategyWorkspace,
} from "@/lib/captain-strategy-model";
import { slotLabel } from "@/lib/mappool-model";
import { slotModInfo } from "@/lib/mod-colors";
import { DraftTierBadge } from "./draft-tier-badge";
import { SheetIcon } from "./sheet-icon";
import styles from "./captain-strategy.module.css";

type Plan = Omit<CaptainStrategyWorkspace["plan"]["maps"][number], "entryId">;

export function CaptainStrategyMap({
  entry,
  plan,
  roster,
  actionLabels,
  busy,
  readOnly,
  onChange,
}: {
  entry: CaptainStrategyWorkspace["entries"][number];
  plan: Plan;
  roster: CaptainStrategyWorkspace["roster"];
  actionLabels: Record<Plan["action"], string>;
  busy: boolean;
  readOnly: boolean;
  onChange: (plan: Plan) => void;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const [panel, setPanel] = useState<"lineup" | "note" | null>(null);
  const banned = plan.action === "ban";
  const lineupOpen = !banned && panel === "lineup";
  const slot = slotLabel(entry.category, entry.position);
  const { bg, color } = slotModInfo(slot);
  const url = beatmapLinks(entry.beatmapId, null).web;
  const title = entry.title || `#${entry.beatmapId}`;
  const metadata = [entry.artist, entry.difficulty, entry.mapper]
    .filter(Boolean)
    .join(" · ");
  const players = roster.filter((member) =>
    plan.playerIds.includes(member.osuId),
  );
  const lineupLabel = `${slot} · ${tr("Starting lineup")}`;
  const noteLabel = `${slot} · ${tr("Map note")}`;
  function changeEx(ex: boolean) {
    onChange({
      ...plan,
      ex,
      playerIds: players
        .filter((member) => !ex || canPlayStrategyEx(member))
        .map((member) => member.osuId),
    });
  }
  return (
    <li className={styles.map} data-action={plan.action}>
      <div className={styles.mapMain}>
        <div className={styles.identity}>
          <span className={styles.slot} style={{ backgroundColor: bg, color }}>
            {slot}
          </span>
          <div>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer">
                {title}
              </a>
            ) : (
              <strong>{title}</strong>
            )}
            {metadata && <small title={metadata}>{metadata}</small>}
          </div>
        </div>
        <div
          className={styles.actions}
          role="radiogroup"
          aria-label={`${slot} · ${tr("Strategy")}`}
        >
          {(["neutral", "pick", "ban"] as const).map((action) => (
            <label key={action} data-action={action}>
              <input
                type="radio"
                name={`${id}-action`}
                checked={plan.action === action}
                disabled={busy || readOnly}
                onChange={() => {
                  if (action === "ban" && panel === "lineup") setPanel(null);
                  onChange({ ...plan, action });
                }}
              />
              <span>{actionLabels[action]}</span>
            </label>
          ))}
        </div>
        <div className={styles.mapTools}>
          <button
            type="button"
            aria-label={lineupLabel}
            disabled={banned}
            aria-expanded={lineupOpen}
            aria-controls={`${id}-lineup`}
            onClick={() => setPanel(panel === "lineup" ? null : "lineup")}
          >
            <SheetIcon kind="lineup" />
            {tr("Starting lineup")}
            {!banned && players.length > 0 && <b>{players.length}</b>}
            {!banned && plan.ex && <em>EX</em>}
          </button>
          <button
            type="button"
            aria-label={noteLabel}
            title={tr("Map note")}
            data-filled={Boolean(plan.note)}
            aria-expanded={panel === "note"}
            aria-controls={`${id}-note`}
            onClick={() => setPanel(panel === "note" ? null : "note")}
          >
            <SheetIcon kind="note" />
          </button>
        </div>
      </div>
      {!banned && players.length > 0 && !lineupOpen && (
        <p className={styles.rowSummary}>
          <SheetIcon kind="lineup" />
          {players.map((member) => member.username).join(" · ")}
        </p>
      )}
      {plan.note && panel !== "note" && (
        <p className={styles.rowSummary}>
          <SheetIcon kind="note" />
          <span className={styles.excerpt}>{plan.note}</span>
        </p>
      )}
      <div className={styles.editor} id={`${id}-lineup`} hidden={!lineupOpen}>
        <div className={styles.lineupHeading}>
          <strong>{tr("Starting lineup")}</strong>
          <label className={styles.exToggle}>
            <input
              type="checkbox"
              checked={plan.ex}
              disabled={busy || readOnly || banned}
              onChange={(e) => changeEx(e.target.checked)}
            />{" "}
            EX
          </label>
          <small>{tr("EX excludes the captain and Tier 1 players.")}</small>
        </div>
        <div className={styles.players}>
          {roster.map((member) => {
            const selected = plan.playerIds.includes(member.osuId);
            const excluded = plan.ex && !canPlayStrategyEx(member);
            const tier = member.isCaptain ? 0 : member.tier;
            return (
              <label key={member.osuId} data-excluded={excluded}>
                <input
                  type="checkbox"
                  aria-label={member.username}
                  checked={selected}
                  disabled={busy || readOnly || banned || excluded}
                  onChange={(e) =>
                    onChange({
                      ...plan,
                      playerIds: e.target.checked
                        ? [...plan.playerIds, member.osuId]
                        : plan.playerIds.filter((id) => id !== member.osuId),
                    })
                  }
                />
                <span className={styles.memberName}>{member.username}</span>
                {tier !== null ? (
                  <DraftTierBadge tier={tier} />
                ) : (
                  <small>{tr("Tier unknown")}</small>
                )}
              </label>
            );
          })}
        </div>
      </div>
      <div
        className={styles.editor}
        id={`${id}-note`}
        hidden={panel !== "note"}
      >
        <label className={styles.noteLabel}>
          {tr("Map note")}
          <textarea
            rows={2}
            aria-label={noteLabel}
            maxLength={captainStrategyMapNoteLimit}
            readOnly={readOnly}
            disabled={busy}
            value={plan.note}
            onChange={(e) => onChange({ ...plan, note: e.target.value })}
          />
        </label>
      </div>
    </li>
  );
}

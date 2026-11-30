"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import { MappoolActionIcon } from "./mappool-action-icon";
import { SignedMessageBoard } from "./player-message-board";

export type MappoolReviewViewer = { id?: number };

export function MappoolReviewButton({
  endpoint,
  slot,
  title,
  difficulty,
  viewer,
  summary,
  showAverage = false,
}: {
  endpoint: string;
  slot: string;
  title: string;
  difficulty: string;
  viewer: MappoolReviewViewer;
  summary?: { average: number; count: number };
  showAverage?: boolean;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const average = summary?.average.toLocaleString(tr.locale, {
    maximumFractionDigits: 2,
  });
  const averageLabel =
    average === undefined
      ? tr("No ratings yet")
      : tr("Average rating: {score} out of 5", { score: average });

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [open]);

  return (
    <>
      {showAverage && average !== undefined && (
        <span className="map-card-review-rating" title={averageLabel}>
          <span className="sr-only">{averageLabel}</span>
          <span aria-hidden="true">★ {average} / 5</span>
        </span>
      )}
      <button
        ref={trigger}
        className="secondary mappool-icon-action"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={tr("Review map {value0}", { value0: slot })}
        title={tr("Map reviews")}
        onClick={() => setOpen(true)}
      >
        <MappoolActionIcon kind="review" />
      </button>
      {open && (
        <dialog
          ref={dialog}
          id={id}
          className="map-review-dialog"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-map`}
          onCancel={(event) => event.stopPropagation()}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        >
          <header>
            <div>
              <p className="map-review-kicker">
                {tr("Review map {value0}", { value0: slot })}
              </p>
              <h2 id={`${id}-title`} title={title}>
                {title}
              </h2>
              <p id={`${id}-map`} className="muted" title={difficulty}>
                {difficulty}
              </p>
            </div>
            <button
              className="secondary"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              {tr("Close")}
            </button>
          </header>
          <div className="map-review-content">
            <div className="map-review-summary">
              {summary && average !== undefined ? (
                <>
                  <strong className="map-review-average">
                    <span className="sr-only">{averageLabel}</span>
                    <span
                      className="map-review-average-star"
                      aria-hidden="true"
                    >
                      ★
                    </span>
                    <span aria-hidden="true">
                      {average} <small>/ 5</small>
                    </span>
                  </strong>
                  <div className="map-review-summary-copy">
                    <span aria-hidden="true">{tr("Average rating")}</span>
                    <span className="muted">
                      {tr("{count, plural, one {# rating} other {# ratings}}", {
                        count: summary.count,
                      })}
                    </span>
                  </div>
                </>
              ) : (
                <div className="map-review-summary-copy">
                  <span>{tr("Average rating")}</span>
                  <span className="muted">{averageLabel}</span>
                </div>
              )}
            </div>
            <SignedMessageBoard
              endpoint={endpoint}
              name={title}
              signedIn={viewer.id !== undefined}
              viewerId={viewer.id}
              showAll
              review
              onChange={router.refresh}
            />
          </div>
        </dialog>
      )}
    </>
  );
}

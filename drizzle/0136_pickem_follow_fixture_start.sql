ALTER TABLE "pickem_windows" ADD COLUMN "follows_fixture_start" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- A version-zero window has never had its deadline shortened or manually changed.
UPDATE pickem_windows AS w
SET follows_fixture_start = true
FROM fixtures AS f
WHERE w.fixture_id = f.id
  AND w.edition_slug = f.edition_slug
  AND w.void_reason IS NULL
  AND w.version = 0
  AND f.status = 'scheduled'
  AND w.closes_at = f.scheduled_at;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION pickem_track_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed_at timestamptz := clock_timestamp();
  has_scheduled_start boolean := NEW.status = 'scheduled' AND NEW.scheduled_at IS NOT NULL;
  cutoff timestamptz := CASE WHEN has_scheduled_start THEN NEW.scheduled_at ELSE changed_at END;
BEGIN
  IF ROW(OLD.home_team_id, OLD.away_team_id, OLD.round_id,
         OLD.home_source_id, OLD.away_source_id, OLD.home_source_outcome, OLD.away_source_outcome)
     IS DISTINCT FROM
     ROW(NEW.home_team_id, NEW.away_team_id, NEW.round_id,
         NEW.home_source_id, NEW.away_source_id, NEW.home_source_outcome, NEW.away_source_outcome)
     OR NEW.status = 'cancelled' THEN
    UPDATE pickem_windows
    SET void_reason = CASE WHEN NEW.status = 'cancelled' THEN 'cancelled' ELSE 'fixture_changed' END,
        version = version + 1
    WHERE fixture_id = NEW.id AND void_reason IS NULL;
  ELSIF OLD.scheduled_at IS DISTINCT FROM NEW.scheduled_at
        OR (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('in_progress', 'ended')) THEN
    UPDATE pickem_windows
    SET closes_at = CASE
          WHEN has_scheduled_start AND follows_fixture_start AND closes_at > changed_at
          THEN cutoff ELSE LEAST(closes_at, cutoff) END,
        version = version + 1
    WHERE fixture_id = NEW.id AND void_reason IS NULL
      AND (
        closes_at > cutoff
        OR (has_scheduled_start AND follows_fixture_start AND closes_at > changed_at AND closes_at < cutoff)
      );
  END IF;
  RETURN NULL;
END
$$;

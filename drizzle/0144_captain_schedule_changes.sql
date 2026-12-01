CREATE TABLE "discord_fixture_changes" (
	"fixture_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"destination_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"previous_start" timestamp with time zone,
	"official_start" timestamp with time zone,
	"home_team_id" uuid,
	"away_team_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"failure" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discord_fixture_changes_fixture_id_version_pk" PRIMARY KEY("fixture_id","version")
);
--> statement-breakpoint
ALTER TABLE "discord_schedule_deliveries" ADD COLUMN "decision" jsonb;--> statement-breakpoint
ALTER TABLE "discord_fixture_changes" ADD CONSTRAINT "discord_fixture_changes_fixture_id_fixtures_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."fixtures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discord_fixture_changes_ready_idx" ON "discord_fixture_changes" USING btree ("next_attempt_at") WHERE "discord_fixture_changes"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "discord_fixture_changes_sending_idx" ON "discord_fixture_changes" USING btree ("updated_at") WHERE "discord_fixture_changes"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "discord_fixture_changes_destination_idx" ON "discord_fixture_changes" USING btree ("destination_id");
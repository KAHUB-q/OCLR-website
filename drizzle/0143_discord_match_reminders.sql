CREATE TABLE "discord_match_reminders" (
	"fixture_id" uuid NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"failure" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discord_match_reminders_fixture_id_scheduled_at_pk" PRIMARY KEY("fixture_id","scheduled_at")
);
--> statement-breakpoint
ALTER TABLE "discord_match_reminders" ADD CONSTRAINT "discord_match_reminders_fixture_id_fixtures_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."fixtures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discord_match_reminders_active_idx" ON "discord_match_reminders" USING btree ("status","scheduled_at") WHERE "discord_match_reminders"."status" IN ('pending', 'sending');--> statement-breakpoint
CREATE INDEX "fixtures_reminder_time_idx" ON "fixtures" USING btree ("scheduled_at") WHERE "fixtures"."published_at" IS NOT NULL AND "fixtures"."status" = 'scheduled';
CREATE TABLE "discord_schedule_deliveries" (
	"request_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"destination_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"failure" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discord_schedule_deliveries_request_id_version_pk" PRIMARY KEY("request_id","version")
);
--> statement-breakpoint
ALTER TABLE "discord_result_settings" ADD COLUMN "proposals_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "discord_schedule_deliveries" ADD CONSTRAINT "discord_schedule_deliveries_request_id_schedule_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."schedule_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discord_schedule_deliveries_ready_idx" ON "discord_schedule_deliveries" USING btree ("next_attempt_at") WHERE "discord_schedule_deliveries"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "discord_schedule_deliveries_sending_idx" ON "discord_schedule_deliveries" USING btree ("updated_at") WHERE "discord_schedule_deliveries"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "discord_schedule_deliveries_destination_idx" ON "discord_schedule_deliveries" USING btree ("destination_id");--> statement-breakpoint
ALTER TABLE "discord_result_settings" ADD CONSTRAINT "discord_proposals_require_destination" CHECK (NOT "discord_result_settings"."proposals_enabled" OR "discord_result_settings"."destination_id" IS NOT NULL);
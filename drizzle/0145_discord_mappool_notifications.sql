CREATE TABLE "discord_mappool_deliveries" (
	"pool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"destination_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"changes" jsonb NOT NULL,
	"last_recipient_uid" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"failure" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discord_mappool_deliveries_pool_id_version_pk" PRIMARY KEY("pool_id","version")
);
--> statement-breakpoint
ALTER TABLE "discord_mappool_deliveries" ADD CONSTRAINT "discord_mappool_deliveries_pool_id_mappools_id_fk" FOREIGN KEY ("pool_id") REFERENCES "public"."mappools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discord_mappool_deliveries_ready_idx" ON "discord_mappool_deliveries" USING btree ("next_attempt_at") WHERE "discord_mappool_deliveries"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "discord_mappool_deliveries_sending_idx" ON "discord_mappool_deliveries" USING btree ("updated_at") WHERE "discord_mappool_deliveries"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "discord_mappool_deliveries_destination_idx" ON "discord_mappool_deliveries" USING btree ("destination_id");
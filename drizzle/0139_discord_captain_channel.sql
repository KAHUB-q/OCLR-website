ALTER TABLE "discord_result_settings" DROP CONSTRAINT "discord_proposals_require_destination";--> statement-breakpoint
ALTER TABLE "discord_result_settings" ADD COLUMN "proposal_destination_id" uuid;--> statement-breakpoint
ALTER TABLE "discord_result_settings" ADD COLUMN "proposal_sealed_url" text;--> statement-breakpoint
-- The previous release used the result channel. Require an explicit captain channel.
UPDATE "discord_result_settings" SET "proposals_enabled" = false, "revision" = "revision" + 1 WHERE "proposals_enabled";
--> statement-breakpoint
UPDATE "discord_schedule_deliveries"
SET "status" = CASE WHEN "status" = 'sending' THEN 'attention' ELSE 'cancelled' END,
    "failure" = 'destination_changed', "updated_at" = now()
WHERE "status" IN ('pending', 'sending');
--> statement-breakpoint
ALTER TABLE "discord_result_settings" ADD CONSTRAINT "discord_proposals_credentials" CHECK (("discord_result_settings"."proposal_destination_id" IS NULL) = ("discord_result_settings"."proposal_sealed_url" IS NULL) AND (NOT "discord_result_settings"."proposals_enabled" OR "discord_result_settings"."proposal_destination_id" IS NOT NULL));
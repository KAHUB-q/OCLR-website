CREATE TABLE "captain_discord_bindings" (
	"edition_slug" text NOT NULL,
	"captain_id" bigint NOT NULL,
	"discord_user_id" text NOT NULL,
	CONSTRAINT "captain_discord_bindings_edition_slug_captain_id_pk" PRIMARY KEY("edition_slug","captain_id"),
	CONSTRAINT "captain_discord_user_per_edition" UNIQUE("edition_slug","discord_user_id"),
	CONSTRAINT "captain_discord_valid_user_id" CHECK ("captain_discord_bindings"."discord_user_id" ~ '^[1-9][0-9]{16,19}$' AND (length("captain_discord_bindings"."discord_user_id") < 20 OR "captain_discord_bindings"."discord_user_id" COLLATE "C" <= '18446744073709551615'))
);
--> statement-breakpoint
ALTER TABLE "captain_discord_bindings" ADD CONSTRAINT "captain_discord_appointment_fk" FOREIGN KEY ("edition_slug","captain_id") REFERENCES "public"."captains"("edition_slug","user_id") ON DELETE cascade ON UPDATE no action;
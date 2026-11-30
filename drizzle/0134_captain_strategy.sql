CREATE TABLE "captain_strategy_maps" (
	"plan_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"beatmap_id" bigint NOT NULL,
	"category" "mappool_category" NOT NULL,
	"action" text NOT NULL,
	"note" text NOT NULL,
	CONSTRAINT "captain_strategy_maps_plan_id_entry_id_pk" PRIMARY KEY("plan_id","entry_id"),
	CONSTRAINT "captain_map_action_valid" CHECK ("captain_strategy_maps"."action" IN ('ban', 'pick', 'neutral')),
	CONSTRAINT "captain_map_note_bounded" CHECK (length("captain_strategy_maps"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "captain_strategy_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition_slug" text NOT NULL,
	"team_id" uuid NOT NULL,
	"fixture_id" uuid NOT NULL,
	"opponent_id" uuid NOT NULL,
	"pool_id" uuid NOT NULL,
	"notes" text NOT NULL,
	"version" integer NOT NULL,
	CONSTRAINT "captain_plan_team_fixture_opponent_pool" UNIQUE("team_id","fixture_id","opponent_id","pool_id"),
	CONSTRAINT "captain_plan_valid" CHECK ("captain_strategy_plans"."team_id" <> "captain_strategy_plans"."opponent_id" AND "captain_strategy_plans"."version" > 0 AND length("captain_strategy_plans"."notes") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "player_workspace_events" DROP CONSTRAINT "player_workspace_resource_valid";--> statement-breakpoint
ALTER TABLE "captain_strategy_maps" ADD CONSTRAINT "captain_strategy_maps_plan_id_captain_strategy_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."captain_strategy_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "captain_strategy_maps" ADD CONSTRAINT "captain_strategy_maps_entry_id_mappool_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."mappool_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "captain_strategy_plans" ADD CONSTRAINT "captain_plan_team_fk" FOREIGN KEY ("team_id","edition_slug") REFERENCES "public"."teams"("id","edition_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "captain_strategy_plans" ADD CONSTRAINT "captain_plan_opponent_fk" FOREIGN KEY ("opponent_id","edition_slug") REFERENCES "public"."teams"("id","edition_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "captain_strategy_plans" ADD CONSTRAINT "captain_plan_fixture_fk" FOREIGN KEY ("fixture_id","edition_slug") REFERENCES "public"."fixtures"("id","edition_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "captain_strategy_plans" ADD CONSTRAINT "captain_plan_pool_fk" FOREIGN KEY ("pool_id","edition_slug") REFERENCES "public"."mappools"("id","edition_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_workspace_events" ADD CONSTRAINT "player_workspace_resource_valid" CHECK ("player_workspace_events"."resource" IN ('practice','availability','captain_strategy'));
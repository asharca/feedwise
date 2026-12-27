CREATE TABLE "radar" (
	"user_id" text PRIMARY KEY NOT NULL,
	"settings" jsonb,
	"state" jsonb,
	"revision" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "radar" ADD CONSTRAINT "radar_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
UPDATE rules SET enabled = false WHERE auto AND scope = 'hot';
--> statement-breakpoint
UPDATE auto_rules SET refreshed_at = NULL, interests = coalesce((
  SELECT jsonb_agg(term) FROM jsonb_array_elements(interests) term WHERE NOT term ? 'board'
), '[]'::jsonb) WHERE kind = 'hot';
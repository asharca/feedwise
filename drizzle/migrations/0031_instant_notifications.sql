CREATE TABLE "market_follows" (
	"user_id" text NOT NULL,
	"asset_id" uuid NOT NULL,
	CONSTRAINT "market_follows_user_id_asset_id_pk" PRIMARY KEY("user_id","asset_id")
);
--> statement-breakpoint
ALTER TABLE "market_follows" ADD CONSTRAINT "market_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_follows" ADD CONSTRAINT "market_follows_asset_id_market_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."market_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "market_follows_asset_idx" ON "market_follows" USING btree ("asset_id");
--> statement-breakpoint
UPDATE rules SET enabled=false WHERE enabled;
--> statement-breakpoint
UPDATE market_alerts SET enabled=false WHERE enabled;
--> statement-breakpoint
-- A digest-only subscription does not grant permission for round-the-clock alerts.
UPDATE auto_rules a SET channel_ids='[]'::jsonb WHERE kind='hot' AND NOT EXISTS (
 SELECT 1 FROM radar r WHERE r.user_id=a.user_id AND r.settings->>'instant'='true' AND r.settings->>'dailyLimit'<>'0'
);
--> statement-breakpoint
UPDATE radar SET settings=settings - ARRAY['instant','morning','evening','quietStart','quietEnd','timeZone','dailyLimit'] WHERE settings IS NOT NULL;
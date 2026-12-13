CREATE TABLE "fx_rates" (
	"pair" varchar(16) PRIMARY KEY NOT NULL,
	"rate" double precision NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"asset_id" uuid NOT NULL,
	"region" varchar(16),
	"kind" varchar(24) NOT NULL,
	"threshold" double precision NOT NULL,
	"currency" varchar(8) DEFAULT 'CNY' NOT NULL,
	"channel_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cooldown_minutes" integer DEFAULT 360 NOT NULL,
	"last_triggered_at" timestamp,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(80) NOT NULL,
	"category" varchar(16) NOT NULL,
	"name" varchar(160) NOT NULL,
	"symbol" varchar(32),
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "market_assets_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "market_points" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ticker_id" uuid NOT NULL,
	"captured_at" timestamp DEFAULT now() NOT NULL,
	"price" double precision NOT NULL,
	"currency" varchar(8) NOT NULL,
	"price_usd" double precision NOT NULL,
	"price_cny" double precision NOT NULL,
	"change_24h_pct" double precision,
	"in_stock" boolean,
	"meta" jsonb
);
--> statement-breakpoint
CREATE TABLE "market_tickers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_id" uuid NOT NULL,
	"region" varchar(16) NOT NULL,
	"currency" varchar(8) NOT NULL,
	"provider" varchar(24) NOT NULL,
	"external_id" varchar(160) NOT NULL,
	"label" varchar(120) NOT NULL,
	"source_url" text,
	"poll_interval_minutes" integer DEFAULT 360 NOT NULL,
	"last_fetched_at" timestamp,
	"next_fetch_at" timestamp,
	"last_error" text,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "market_tickers_asset_id_region_provider_external_id_unique" UNIQUE("asset_id","region","provider","external_id")
);
--> statement-breakpoint
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_asset_id_market_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."market_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_points" ADD CONSTRAINT "market_points_ticker_id_market_tickers_id_fk" FOREIGN KEY ("ticker_id") REFERENCES "public"."market_tickers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_tickers" ADD CONSTRAINT "market_tickers_asset_id_market_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."market_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "market_alerts_user_idx" ON "market_alerts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "market_alerts_asset_idx" ON "market_alerts" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "market_assets_category_idx" ON "market_assets" USING btree ("category","position");--> statement-breakpoint
CREATE INDEX "market_points_ticker_captured_idx" ON "market_points" USING btree ("ticker_id","captured_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "market_tickers_next_fetch_idx" ON "market_tickers" USING btree ("next_fetch_at");--> statement-breakpoint
CREATE INDEX "market_tickers_asset_idx" ON "market_tickers" USING btree ("asset_id");
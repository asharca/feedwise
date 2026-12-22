CREATE TABLE "auto_rules" (
	"user_id" text NOT NULL,
	"kind" varchar(10) NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"channel_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"min_heat" integer DEFAULT 20 NOT NULL,
	"excluded" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"interests" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"refreshed_at" timestamp,
	CONSTRAINT "auto_rules_user_id_kind_pk" PRIMARY KEY("user_id","kind")
);
--> statement-breakpoint
CREATE TABLE "browse_history" (
	"user_id" text NOT NULL,
	"kind" varchar(12) NOT NULL,
	"key" varchar(80) NOT NULL,
	"title" text NOT NULL,
	"visits" integer DEFAULT 1 NOT NULL,
	"last_visited_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "browse_history_user_id_kind_key_pk" PRIMARY KEY("user_id","kind","key")
);
--> statement-breakpoint
ALTER TABLE "market_alerts" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "auto_rules" ADD CONSTRAINT "auto_rules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "browse_history" ADD CONSTRAINT "browse_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_alerts_auto_idx" ON "market_alerts" USING btree ("user_id","asset_id","kind") WHERE "market_alerts"."auto";--> statement-breakpoint
CREATE UNIQUE INDEX "rules_auto_idx" ON "rules" USING btree ("user_id") WHERE "rules"."auto";
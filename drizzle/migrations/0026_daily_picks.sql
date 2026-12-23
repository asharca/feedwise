CREATE TABLE "daily_picks" (
	"user_id" text NOT NULL,
	"article_id" uuid NOT NULL,
	"day" date NOT NULL,
	"position" integer NOT NULL,
	"reasons" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "daily_picks_user_id_article_id_pk" PRIMARY KEY("user_id","article_id")
);
--> statement-breakpoint
ALTER TABLE "daily_picks" ADD CONSTRAINT "daily_picks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_picks" ADD CONSTRAINT "daily_picks_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "daily_picks_user_day_idx" ON "daily_picks" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "daily_picks_article_idx" ON "daily_picks" USING btree ("article_id");
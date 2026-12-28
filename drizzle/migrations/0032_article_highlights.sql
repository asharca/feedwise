CREATE TABLE "article_highlights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"article_id" uuid NOT NULL,
	"start_offset" integer NOT NULL,
	"quote" text NOT NULL,
	"prefix" text NOT NULL,
	"suffix" text NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "article_highlights" ADD CONSTRAINT "article_highlights_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_highlights" ADD CONSTRAINT "article_highlights_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "highlight_location_idx" ON "article_highlights" USING btree ("user_id","article_id","start_offset",md5("quote"));--> statement-breakpoint
CREATE INDEX "highlight_latest_idx" ON "article_highlights" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);
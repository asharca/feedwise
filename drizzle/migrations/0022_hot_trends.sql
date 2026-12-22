CREATE TABLE "hot_trends" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"fingerprint" varchar(40) NOT NULL,
	"clusters" jsonb NOT NULL,
	"computed_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hot_items" ADD COLUMN "embedding" real[];--> statement-breakpoint
ALTER TABLE "hot_items" ADD COLUMN "embedding_key" varchar(40);--> statement-breakpoint
ALTER TABLE "hot_sources" ADD COLUMN "last_success_at" timestamp;--> statement-breakpoint
CREATE INDEX "hot_ranks_item_idx" ON "hot_ranks" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "rule_hot_hits_item_idx" ON "rule_hot_hits" USING btree ("item_id");--> statement-breakpoint
-- Weibo and Baidu entries are now identified by title instead of URL (lib/hot/client.ts titleKey).
-- Rewrite stored keys the same way, or every current entry would look new and trigger rules once.
WITH keyed AS (
	SELECT "id", row_number() OVER (
		PARTITION BY "source_key", regexp_replace(btrim(regexp_replace(normalize("title", NFKC), '\s+', ' ', 'g')), '^#|#$', '', 'g')
		ORDER BY "last_seen_at" DESC, "id"
	) AS "position"
	FROM "hot_items" WHERE "source_key" IN ('weibo', 'baidu')
)
DELETE FROM "hot_items" USING keyed WHERE "hot_items"."id" = keyed."id" AND keyed."position" > 1;--> statement-breakpoint
UPDATE "hot_items"
SET "item_key" = regexp_replace(btrim(regexp_replace(normalize("title", NFKC), '\s+', ' ', 'g')), '^#|#$', '', 'g')
WHERE "source_key" IN ('weibo', 'baidu');

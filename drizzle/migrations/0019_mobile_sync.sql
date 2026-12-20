ALTER TABLE "user_articles" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "user_articles_user_updated_idx" ON "user_articles" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION feedwise_touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_user_articles_updated_at ON "user_articles";--> statement-breakpoint
CREATE TRIGGER trg_user_articles_updated_at
  BEFORE UPDATE ON "user_articles"
  FOR EACH ROW
  EXECUTE FUNCTION feedwise_touch_updated_at();
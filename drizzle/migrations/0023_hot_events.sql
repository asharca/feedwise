CREATE TABLE "hot_event_follows" (
	"user_id" text NOT NULL,
	"event_id" uuid NOT NULL,
	"channel_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notified_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hot_event_follows_user_id_event_id_pk" PRIMARY KEY("user_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "hot_event_items" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"rank" integer,
	"joined_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hot_event_points" (
	"event_id" uuid NOT NULL,
	"captured_at" timestamp NOT NULL,
	"score" real NOT NULL,
	"sources" integer NOT NULL,
	CONSTRAINT "hot_event_points_event_id_captured_at_pk" PRIMARY KEY("event_id","captured_at")
);
--> statement-breakpoint
CREATE TABLE "hot_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"score" real NOT NULL,
	"peak_score" real NOT NULL,
	"first_seen_at" timestamp NOT NULL,
	"last_seen_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hot_event_follows" ADD CONSTRAINT "hot_event_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hot_event_follows" ADD CONSTRAINT "hot_event_follows_event_id_hot_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."hot_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hot_event_items" ADD CONSTRAINT "hot_event_items_item_id_hot_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."hot_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hot_event_items" ADD CONSTRAINT "hot_event_items_event_id_hot_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."hot_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hot_event_points" ADD CONSTRAINT "hot_event_points_event_id_hot_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."hot_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hot_event_follows_event_idx" ON "hot_event_follows" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "hot_event_items_event_idx" ON "hot_event_items" USING btree ("event_id");--> statement-breakpoint
ALTER TABLE "hot_trends" DROP COLUMN "clusters";--> statement-breakpoint
-- Events are built by the next clustering run; forget the last one so it does not wait for a board change.
DELETE FROM "hot_trends";

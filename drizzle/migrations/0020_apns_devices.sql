CREATE TABLE "apns_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"device_token" varchar(256) NOT NULL,
	"environment" varchar(16) DEFAULT 'production' NOT NULL,
	"bundle_id" varchar(128) DEFAULT 'top.ashark.feedwise' NOT NULL,
	"device_name" varchar(120),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "apns_devices_device_token_unique" UNIQUE("device_token")
);
--> statement-breakpoint
ALTER TABLE "apns_devices" ADD CONSTRAINT "apns_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apns_devices_user_idx" ON "apns_devices" USING btree ("user_id");
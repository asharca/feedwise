CREATE TABLE "ai_chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"seq" bigserial NOT NULL,
	"role" varchar(12) NOT NULL,
	"status" varchar(12) NOT NULL,
	"content" text NOT NULL,
	"trace" jsonb,
	"turn_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_chats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"title" varchar(80) NOT NULL,
	"conversation_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_chat_messages" ADD CONSTRAINT "ai_chat_messages_chat_id_ai_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."ai_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_chat_messages_chat_seq_idx" ON "ai_chat_messages" USING btree ("chat_id","seq");--> statement-breakpoint
CREATE INDEX "ai_chat_messages_turn_idx" ON "ai_chat_messages" USING btree ("turn_id") WHERE "ai_chat_messages"."turn_id" is not null;--> statement-breakpoint
CREATE INDEX "ai_chats_user_updated_idx" ON "ai_chats" USING btree ("user_id","updated_at" DESC NULLS LAST);
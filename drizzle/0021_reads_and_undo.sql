CREATE TABLE "message_reads" (
	"user_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_reads_user_id_client_id_pk" PRIMARY KEY("user_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "responded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Everything sent before this release counts as read, so nobody opens the portal to a badge full of old messages.
INSERT INTO "message_reads" ("user_id", "client_id")
SELECT "id", "client_id" FROM "users" WHERE "role" = 'client' AND "client_id" IS NOT NULL
UNION SELECT "user_id", "client_id" FROM "client_access"
ON CONFLICT DO NOTHING;

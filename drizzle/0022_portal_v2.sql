CREATE TYPE "public"."planned_status" AS ENUM('in_progress', 'scheduled', 'waiting_client');--> statement-breakpoint
CREATE TABLE "email_prefs" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"on" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_prefs_user_id_kind_pk" PRIMARY KEY("user_id","kind")
);
--> statement-breakpoint
CREATE TABLE "planned_work" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" "planned_status" DEFAULT 'scheduled' NOT NULL,
	"when_label" text DEFAULT '' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "billing_email" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "home_summary" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "home_summary_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "simple_view" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "email_prefs" ADD CONSTRAINT "email_prefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_work" ADD CONSTRAINT "planned_work_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_work" ADD CONSTRAINT "planned_work_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planned_work_client_idx" ON "planned_work" USING btree ("client_id","sort");--> statement-breakpoint
DROP TRIGGER IF EXISTS portal_notify ON "planned_work";--> statement-breakpoint
CREATE TRIGGER portal_notify AFTER INSERT OR UPDATE OR DELETE ON "planned_work" FOR EACH ROW EXECUTE FUNCTION portal_notify_row();

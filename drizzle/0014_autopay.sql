CREATE TABLE "autopay" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"agency_id" uuid NOT NULL,
	"status" text DEFAULT 'setting_up' NOT NULL,
	"customer_id" text DEFAULT '' NOT NULL,
	"session_id" text,
	"setup_intent_id" text,
	"payment_method_id" text DEFAULT '' NOT NULL,
	"method_type" text DEFAULT '' NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"problem" text DEFAULT '' NOT NULL,
	"enabled_by" uuid,
	"active_since" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "online_payments" ADD COLUMN "auto_invoice" text;--> statement-breakpoint
ALTER TABLE "autopay" ADD CONSTRAINT "autopay_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autopay" ADD CONSTRAINT "autopay_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autopay" ADD CONSTRAINT "autopay_enabled_by_users_id_fk" FOREIGN KEY ("enabled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "online_payments_auto_idx" ON "online_payments" USING btree ("client_id","auto_invoice");--> statement-breakpoint
-- Live updates: the client's Billing page redraws when autopay changes (trigger function from 0011).
DROP TRIGGER IF EXISTS portal_notify ON "autopay";--> statement-breakpoint
CREATE TRIGGER portal_notify AFTER INSERT OR UPDATE OR DELETE ON "autopay" FOR EACH ROW EXECUTE FUNCTION portal_notify_row();

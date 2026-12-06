CREATE TABLE "action_log" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"client_id" uuid,
	"image_id" uuid,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "action_log_action_check" CHECK ("action" in ('image.upload', 'image.metadata_edit', 'image.access_change', 'image.publish', 'image.discard', 'image.archive', 'image.restore', 'image.download', 'licence.revoke', 'client.create', 'client.update', 'client.status_change', 'contact.create', 'contact.update', 'contact.status_change', 'user.status_change', 'setup_link.create', 'settings.ai_update', 'settings.ai_key_remove'))
);
--> statement-breakpoint
ALTER TABLE "action_log" ADD CONSTRAINT "action_log_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_log_actor_id_created_at_idx" ON "action_log" USING btree ("actor_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "action_log_created_at_idx" ON "action_log" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE FUNCTION action_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'action_log is append-only'; END $$;
--> statement-breakpoint
CREATE TRIGGER action_log_append_only BEFORE UPDATE OR DELETE ON action_log
FOR EACH ROW EXECUTE FUNCTION action_log_append_only();
--> statement-breakpoint
CREATE TRIGGER action_log_no_truncate BEFORE TRUNCATE ON action_log
FOR EACH STATEMENT EXECUTE FUNCTION action_log_append_only();

ALTER TABLE "licences" ADD COLUMN "revoked_by" uuid;--> statement-breakpoint
ALTER TABLE "licences" ADD COLUMN "revoke_reason" text;--> statement-breakpoint
ALTER TABLE "licences" ADD COLUMN "credit_flagged" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "licences" ADD CONSTRAINT "licences_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "licences" ADD CONSTRAINT "licences_revoke_check" CHECK (("licences"."revoked_at" is null and "licences"."revoked_by" is null and "licences"."revoke_reason" is null) or ("licences"."revoked_at" is not null and "licences"."revoked_by" is not null and "licences"."revoke_reason" is not null));
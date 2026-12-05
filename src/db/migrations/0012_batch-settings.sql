CREATE TABLE "batch_clients" (
	"batch_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	CONSTRAINT "batch_clients_batch_id_client_id_pk" PRIMARY KEY("batch_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "ai_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "place_names_to_ai" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "shared_keywords" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "images" ADD COLUMN "ai_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "images" ADD COLUMN "place_names_to_ai" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "batch_clients" ADD CONSTRAINT "batch_clients_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_clients" ADD CONSTRAINT "batch_clients_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batch_clients_client_id_idx" ON "batch_clients" USING btree ("client_id");
ALTER TABLE "fixed_bills" DROP CONSTRAINT "fixed_bills_category_id_categories_id_fk";
--> statement-breakpoint
ALTER TABLE "merchant_rules" DROP CONSTRAINT "merchant_rules_category_id_categories_id_fk";
--> statement-breakpoint
ALTER TABLE "savings_movements" ADD COLUMN "source" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "savings_movements" ALTER COLUMN "source" SET DEFAULT 'manual';--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "fixed_bills" ADD CONSTRAINT "fixed_bills_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_rules" ADD CONSTRAINT "merchant_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_fixed_bill_id_idx" ON "transactions" USING btree ("fixed_bill_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_external_id_unique" UNIQUE("external_id");
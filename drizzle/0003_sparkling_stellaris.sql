ALTER TABLE "participants" ADD COLUMN "read_to_receiver_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "read_from_giver_at" timestamp with time zone;
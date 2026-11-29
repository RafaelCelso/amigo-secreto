ALTER TABLE "events" ADD COLUMN "live_reveal_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "gift_bought_at" timestamp with time zone;
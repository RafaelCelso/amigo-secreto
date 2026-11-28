ALTER TABLE "events" ADD COLUMN "draw_mode" text DEFAULT 'organizer' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "pick_opened_at" timestamp with time zone;
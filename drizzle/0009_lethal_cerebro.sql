CREATE TABLE "deleted_invites" (
	"code" text PRIMARY KEY NOT NULL,
	"event_name" text NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);

import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { StoredWish } from "@/lib/wish";

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    ownerUserId: text("owner_user_id").notNull(),
    inviteCode: text("invite_code").notNull().unique(),
    suggestedValue: text("suggested_value"),
    exchangeDate: timestamp("exchange_date", { withTimezone: true }),
    revealMode: text("reveal_mode", { enum: ["immediate", "scheduled"] })
      .notNull()
      .default("immediate"),
    revealAt: timestamp("reveal_at", { withTimezone: true }),
    // Avoid repeating the pairs of a previous event (applied only on the server at draw time).
    avoidEventId: uuid("avoid_event_id"),
    // "organizer": the organizer runs the draw. "participants": each one picks a face-down card.
    drawMode: text("draw_mode", { enum: ["organizer", "participants"] })
      .notNull()
      .default("organizer"),
    // participants mode: when the organizer closed the list and opened the card picking.
    pickOpenedAt: timestamp("pick_opened_at", { withTimezone: true }),
    // when the organizer first opened the live reveal (shows every pair on one screen); everyone sees this
    liveRevealStartedAt: timestamp("live_reveal_started_at", { withTimezone: true }),
    // last "faltam N dias" reminder pushed (N), so the daily job never repeats one
    lastReminderDays: integer("last_reminder_days"),
    // Set once every participant has a pair (right away in organizer mode; after the last pick otherwise).
    drawnAt: timestamp("drawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_owner_idx").on(t.ownerUserId)],
);

export const participants = pgTable(
  "participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    nickname: text("nickname"),
    avatar: text("avatar"), // app path of the photo in R2 (/api/imagens/avatars/…); old rows may hold a data URL
    userId: text("user_id"), // Neon Auth user who IS this participant
    guardianUserId: text("guardian_user_id"), // user who manages a dependent (no phone)
    // Card attributes ("game card" stats)
    cardTitle: text("card_title"),
    clothingSize: text("clothing_size"),
    shoeSize: text("shoe_size"),
    wish: text("wish"),
    wishImage: text("wish_image"), // photo of the main gift (app path in R2, /api/imagens/wishes/…)
    wishLink: text("wish_link"), // product link of the main gift (http/https only)
    priceRange: text("price_range"),
    funFact: text("fun_fact"),
    notes: text("notes"),
    // gift ideas: {text, image, link} objects (image = app path in R2); older rows may hold plain strings
    wishItems: jsonb("wish_items").$type<StoredWish[]>().notNull().default([]),
    // Anonymous messages read up to: thread with the person I drew / thread with the person who drew me.
    readToReceiverAt: timestamp("read_to_receiver_at", { withTimezone: true }),
    readFromGiverAt: timestamp("read_from_giver_at", { withTimezone: true }),
    // the giver marked the gift for the person they drew as bought
    giftBoughtAt: timestamp("gift_bought_at", { withTimezone: true }),
    /** first time this person flipped their secret friend card (shown to the event as "Já viu a carta") */
    cardSeenAt: timestamp("card_seen_at", { withTimezone: true }),
    // co-organizer: a linked participant the organizer invited to help (same powers, except deleting the event
    // and choosing co-organizers)
    coOrganizer: boolean("co_organizer").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("participants_event_idx").on(t.eventId),
    index("participants_user_idx").on(t.userId),
    // one participant per account per event (joining twice is a no-op)
    uniqueIndex("participants_event_user_uq").on(t.eventId, t.userId).where(sql`${t.userId} is not null`),
    index("participants_guardian_idx").on(t.guardianUserId),
  ],
);

export const exclusions = pgTable(
  "exclusions",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    giverId: uuid("giver_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    receiverId: uuid("receiver_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.giverId, t.receiverId] }), index("exclusions_event_idx").on(t.eventId)],
);

// receiverEnc is AES-256-GCM encrypted: nobody (not even the organizer) can read pairs from the UI/API.
export const assignments = pgTable(
  "assignments",
  {
    giverId: uuid("giver_id")
      .primaryKey()
      .references(() => participants.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    receiverEnc: text("receiver_enc").notNull(),
  },
  (t) => [index("assignments_event_idx").on(t.eventId)],
);

// Anonymous notes. A thread is identified by the giver; fromGiver tells the direction.
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    giverId: uuid("giver_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    fromGiver: boolean("from_giver").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_thread_idx").on(t.giverId, t.createdAt)],
);

// Web push subscriptions: one per device/browser where the user turned notifications on.
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

// Invite codes of deleted events: never handed out again, and the join page can say the event was deleted.
export const deletedInvites = pgTable("deleted_invites", {
  code: text("code").primaryKey(),
  eventName: text("event_name").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Event = typeof events.$inferSelect;
export type Participant = typeof participants.$inferSelect;

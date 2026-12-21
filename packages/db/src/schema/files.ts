import { bigint, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { fileStatusEnum, fileVisibilityEnum } from "./enums";

export const files = pgTable(
  "files",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Not a foreign key so files survive user deletion for audit; enforced in the app. */
    ownerId: uuid(),
    visibility: fileVisibilityEnum().notNull().default("private"),
    key: text().notNull().unique(),
    name: text().notNull(),
    mime: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    sha256: text(),
    purpose: text().notNull().default("attachment"),
    status: fileStatusEnum().notNull().default("pending"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("files_owner_idx").on(t.ownerId)],
);

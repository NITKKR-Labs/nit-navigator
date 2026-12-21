import {
  doublePrecision,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { buildingCategoryEnum, degreeEnum, roomKindEnum } from "./enums";

export const departments = pgTable("departments", {
  id: uuid().primaryKey().defaultRandom(),
  code: text().notNull().unique(),
  name: text().notNull(),
});

export const programs = pgTable(
  "programs",
  {
    id: uuid().primaryKey().defaultRandom(),
    departmentId: uuid()
      .notNull()
      .references(() => departments.id),
    code: text().notNull(),
    name: text().notNull(),
    degree: degreeEnum().notNull(),
    durationYears: integer().notNull().default(4),
  },
  (t) => [uniqueIndex("programs_code_idx").on(t.code)],
);

export const batches = pgTable(
  "batches",
  {
    id: uuid().primaryKey().defaultRandom(),
    programId: uuid()
      .notNull()
      .references(() => programs.id),
    admissionYear: integer().notNull(),
    graduationYear: integer().notNull(),
    name: text().notNull(),
  },
  (t) => [uniqueIndex("batches_program_year_idx").on(t.programId, t.admissionYear)],
);

export const sections = pgTable(
  "sections",
  {
    id: uuid().primaryKey().defaultRandom(),
    batchId: uuid()
      .notNull()
      .references(() => batches.id),
    name: text().notNull(),
  },
  (t) => [uniqueIndex("sections_batch_name_idx").on(t.batchId, t.name)],
);

export const buildings = pgTable("buildings", {
  id: uuid().primaryKey().defaultRandom(),
  code: text().notNull().unique(),
  name: text().notNull(),
  category: buildingCategoryEnum().notNull().default("academic"),
  description: text(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  /** Map position on the bundled campus schematic, 0–1000 on each axis. */
  mapX: integer(),
  mapY: integer(),
});

export const rooms = pgTable("rooms", {
  id: uuid().primaryKey().defaultRandom(),
  buildingId: uuid()
    .notNull()
    .references(() => buildings.id),
  code: text().notNull().unique(),
  name: text(),
  floor: integer().notNull().default(0),
  capacity: integer(),
  kind: roomKindEnum().notNull().default("classroom"),
});

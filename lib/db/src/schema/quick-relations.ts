import { pgTable, text, boolean, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

/** Non-authorizing, domain-separated safety pseudonyms; never public. */
export const quickRelationsTable = pgTable("loodie_quick_relations", {
  viewerKey: text("viewer_key").notNull(),
  subjectKey: text("subject_key").notNull(),
  muted: boolean("muted").notNull().default(false),
  blocked: boolean("blocked").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.viewerKey, t.subjectKey] })]);
export const insertQuickRelationSchema = createInsertSchema(quickRelationsTable);
export type QuickRelation = typeof quickRelationsTable.$inferSelect;

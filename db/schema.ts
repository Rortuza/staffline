import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
export const workspace = sqliteTable("workspace", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
});

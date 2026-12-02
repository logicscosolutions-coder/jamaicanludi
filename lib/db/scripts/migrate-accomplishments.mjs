import pg from "pg";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to apply accomplishments.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0004-accomplishments.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../migrations/0005-milestone-announcements.sql", import.meta.url), "utf8"));
  console.log("Applied additive accomplishments schema.");
} finally { await pool.end(); }

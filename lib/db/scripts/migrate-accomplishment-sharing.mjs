import pg from "pg";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to apply accomplishment sharing.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0005-accomplishment-sharing.sql", import.meta.url), "utf8"));
  console.log("Applied opt-in room accomplishment sharing schema.");
} finally { await pool.end(); }

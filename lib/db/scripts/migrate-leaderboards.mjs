import pg from "pg";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to apply leaderboard enrollment.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0008-leaderboard-enrollments.sql", import.meta.url), "utf8"));
  console.log("Applied separate opt-in public leaderboard schema.");
} finally { await pool.end(); }

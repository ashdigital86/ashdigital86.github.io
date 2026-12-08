import postgres from "postgres";
import { env } from "./env";

declare global {
  var __sql: postgres.Sql | undefined;
}

function create() {
  if (!env.databaseUrl) {
    throw new Error("DATABASE_URL is not set. See .env.example.");
  }
  return postgres(env.databaseUrl, {
    max: Number(process.env.DATABASE_POOL_SIZE ?? 5),
    // Required for transaction-mode poolers such as Supabase's port 6543.
    prepare: false,
    onnotice: () => {},
    transform: { undefined: null },
  });
}

/** Shared connection pool (reused across hot reloads in development). */
export function db(): postgres.Sql {
  if (!globalThis.__sql) globalThis.__sql = create();
  return globalThis.__sql;
}

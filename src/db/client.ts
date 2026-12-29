import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { DB_POOL_SIZE } from "@/constants/db";
import * as schema from "@/db/schema";

export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, max: DB_POOL_SIZE });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on("error", (error) => console.error("Idle database connection failed:", error.message));

  return drizzle(pool, { schema });
}

export type Db = ReturnType<typeof createDb>;

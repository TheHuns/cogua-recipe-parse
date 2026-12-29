import { defineConfig } from "drizzle-kit";

import { MIGRATIONS_DIRECTORY } from "./src/constants/db";

// Only used to generate migrations. Netlify applies them on deploy, db:dev applies them locally.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: MIGRATIONS_DIRECTORY,
  // Netlify needs <number>_<slug>.sql, applied in name order.
  migrations: { prefix: "timestamp" },
});

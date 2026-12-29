import { NetlifyDB } from "@netlify/database-dev";

import { MIGRATIONS_DIRECTORY } from "@/constants/db";

type LocalDatabaseOptions = {
  /** Where to keep the data. Leave out for an in-memory database. */
  directory?: string;
  /** Leave out for a random free port. */
  port?: number;
};

/** Starts a local Postgres with every migration applied. */
export async function startLocalDatabase(options: LocalDatabaseOptions = {}) {
  const server = new NetlifyDB(options);
  const connectionString = await server.start();
  await server.applyMigrations(MIGRATIONS_DIRECTORY);

  return { connectionString, stop: () => server.stop() };
}

export const MIGRATIONS_DIRECTORY = "netlify/database/migrations";
export const LOCAL_DB_DIRECTORY = ".netlify/recipe-reader-db";
export const LOCAL_DB_PORT = 5433;

// The local emulator shares one Postgres session between all connections, so
// a second connection could write inside another one's transaction.
export const DB_POOL_SIZE = 1;

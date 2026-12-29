import { LOCAL_DB_DIRECTORY, LOCAL_DB_PORT } from "@/constants/db";
import { startLocalDatabase } from "@/db/local";

async function main() {
  const database = await startLocalDatabase({ directory: LOCAL_DB_DIRECTORY, port: LOCAL_DB_PORT });
  console.log(`Local database ready: ${database.connectionString}\nPress Ctrl+C to stop.`);

  const shutDown = async () => {
    await database.stop();
    process.exit(0);
  };
  process.once("SIGINT", shutDown);
  process.once("SIGTERM", shutDown);
}

main().catch((error) => {
  console.error("Could not start the local database:", error);
  process.exit(1);
});

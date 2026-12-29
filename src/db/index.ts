import { getConnectionString } from "@netlify/database";

import { createDb } from "@/db/client";
import { createRunStore, type RunStore } from "@/db/run-store";

let store: RunStore | undefined;

// Connects on first use, not on import: builds have no database.
export function getRunStore(): RunStore {
  store ??= createRunStore(createDb(getConnectionString()));
  return store;
}
